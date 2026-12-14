import confetti from 'canvas-confetti';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, workspaceFrom } from '../utils/api';
import { EMPTY_STATS, isActiveJob, selectWorkspace } from './workspaceSelectors';

const LearnerContext = createContext(null);
const emptyAssistant = { open: false, draft: '', nodeId: undefined };

export function LearnerProvider({ children }) {
  const [workspace, setWorkspace] = useState(null);
  const [session, setSession] = useState('loading');
  const [sessionError, setSessionError] = useState('');
  const [identity, setIdentity] = useState(null);
  const [trackedJob, setTrackedJob] = useState(null);
  const [jobStarting, setJobStarting] = useState(false);
  const [jobPollError, setJobPollError] = useState('');
  const [pollAttempt, setPollAttempt] = useState(0);
  const [pendingNodes, setPendingNodes] = useState({});
  const [resourceUpdates, setResourceUpdates] = useState({});
  const [pendingResources, setPendingResources] = useState({});
  const [assistant, setAssistant] = useState(emptyAssistant);

  const epoch = useRef(0);
  const workspaceQueue = useRef(Promise.resolve());
  const nodeLocks = useRef(new Set());
  const resourceLocks = useRef(new Set());
  const resourceRevision = useRef(0);
  const jobLock = useRef(false);

  const clearSession = useCallback(() => {
    epoch.current += 1;
    workspaceQueue.current = Promise.resolve();
    nodeLocks.current.clear();
    resourceLocks.current.clear();
    resourceRevision.current = 0;
    jobLock.current = false;
    setWorkspace(null);
    setIdentity(null);
    setSessionError('');
    setSession('anonymous');
    setTrackedJob(null);
    setJobStarting(false);
    setJobPollError('');
    setPendingNodes({});
    setResourceUpdates({});
    setPendingResources({});
    setAssistant(emptyAssistant);
  }, []);

  const authenticatedApi = useCallback(async (path, options) => {
    const requestEpoch = epoch.current;
    try {
      const data = await api(path, {...options, ...(options?.onFrame ? {onFrame:frame=>{
        if(requestEpoch !== epoch.current)throw new Error('Your session changed. Try again.');
        options.onFrame(frame);
      }}:{})});
      if (requestEpoch !== epoch.current) throw new Error('Your session changed. Try again.');
      return data;
    } catch (error) {
      if (error.status === 401 && requestEpoch === epoch.current) clearSession();
      throw error;
    }
  }, [clearSession]);

  const restoreSession = useCallback(async (signal) => {
    const requestEpoch = epoch.current;
    setSession('loading');
    setSessionError('');
    try {
      const data = workspaceFrom(await api('/workspace', { signal }));
      if (signal?.aborted || requestEpoch !== epoch.current) return;
      setWorkspace(data);
      setSession('authenticated');
    } catch (error) {
      if (signal?.aborted || requestEpoch !== epoch.current) return;
      if (error.status === 401) {
        clearSession();
      } else {
        setSessionError(error.message);
        setSession('unavailable');
      }
    }
  }, [clearSession]);

  useEffect(() => {
    const controller = new AbortController();
    void restoreSession(controller.signal);
    return () => controller.abort();
  }, [restoreSession]);

  async function authenticate(mode, credentials) {
    const data = workspaceFrom(await api(`/auth/${mode}`, { method: 'POST', body: credentials }));
    clearSession();
    setIdentity({ name: data.profile?.name ?? credentials.name, email: data.profile?.email ?? credentials.email });
    setWorkspace(data);
    setSession('authenticated');
    return data;
  }

  async function signOut() {
    try {
      await api('/auth/sign-out', { method: 'POST' });
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    clearSession();
  }

  const updateWorkspace = useCallback((path, options) => {
    // Full snapshots can arrive in a different order from the writes that produced them.
    const requestEpoch = epoch.current;
    const operation = workspaceQueue.current.then(async () => {
      if (requestEpoch !== epoch.current) throw new Error('Your session changed. Try again.');
      const next = workspaceFrom(await authenticatedApi(path, options));
      if (options?.signal?.aborted || requestEpoch !== epoch.current) return;
      setWorkspace(next);
      return next;
    });
    workspaceQueue.current = operation.catch(() => {});
    return operation;
  }, [authenticatedApi]);

  const job = trackedJob ?? workspace?.job ?? null;
  const activeJobId = isActiveJob(job) ? job.id : null;

  useEffect(() => {
    if (activeJobId == null) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;

    async function poll() {
      try {
        const { job: next } = await authenticatedApi(`/jobs/${encodeURIComponent(activeJobId)}`, { signal });
        if (signal.aborted) return;
        if (!next || !['queued', 'running', 'succeeded', 'failed'].includes(next.status)) {
          throw new Error('HADES did not return the job status.');
        }
        if (isActiveJob(next)) {
          setTrackedJob(next);
          timer = setTimeout(poll, 1200);
          return;
        }
        await updateWorkspace('/workspace', { signal });
        if (!signal.aborted) setTrackedJob(next);
      } catch (error) {
        if (!signal.aborted && error.status !== 401) setJobPollError(error.message);
      }
    }

    void poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeJobId, pollAttempt, authenticatedApi, updateWorkspace]);

  async function startJob(path, body) {
    if (jobLock.current || isActiveJob(job)) return;
    const requestEpoch = epoch.current;
    jobLock.current = true;
    setJobStarting(true);
    setJobPollError('');
    try {
      const { job: next } = await authenticatedApi(path, { method: 'POST', body });
      if (!next?.id || !['queued', 'running', 'succeeded', 'failed'].includes(next.status)) {
        throw new Error('HADES did not return a roadmap job. Reload your workspace before trying again.');
      }
      if (!isActiveJob(next)) await updateWorkspace('/workspace');
      if (requestEpoch === epoch.current) setTrackedJob(next);
      return next;
    } finally {
      if (requestEpoch === epoch.current) {
        jobLock.current = false;
        setJobStarting(false);
      }
    }
  }

  const retryJobStatus = () => {
    setJobPollError('');
    setPollAttempt((count) => count + 1);
  };

  async function updateBranchStatus(nodeId, status) {
    const planId = workspace?.plan?.id;
    if (planId == null || nodeLocks.current.has(nodeId)) return;
    const requestEpoch = epoch.current;
    nodeLocks.current.add(nodeId);
    setPendingNodes((previous) => ({ ...previous, [nodeId]: true }));
    try {
      const saved = await updateWorkspace(`/nodes/${encodeURIComponent(nodeId)}`, {
        method: 'PATCH', body: { status, planId },
      });
      if (requestEpoch === epoch.current && status === 'done' && workspace.progress[nodeId] !== 'done') {
        confetti({ particleCount: 65, spread: 65, ticks: 80, zIndex: 10000, disableForReducedMotion: true });
      }
      return saved;
    } catch (error) {
      if (error.status === 409) void updateWorkspace('/workspace').catch(() => {});
      throw error;
    } finally {
      if (requestEpoch === epoch.current) {
        nodeLocks.current.delete(nodeId);
        setPendingNodes((previous) => ({ ...previous, [nodeId]: false }));
      }
    }
  }

  async function patchResource(resourceId, changes) {
    if (resourceLocks.current.has(resourceId)) return;
    const requestEpoch = epoch.current;
    resourceLocks.current.add(resourceId);
    setPendingResources((previous) => ({ ...previous, [resourceId]: true }));
    try {
      const { progress, isSaved } = await authenticatedApi(`/resource-progress/${encodeURIComponent(resourceId)}`, {
        method: 'PATCH', body: changes,
      });
      const revision = ++resourceRevision.current;
      setResourceUpdates((previous) => ({ ...previous, [resourceId]: { progress, isSaved, revision } }));
      if (changes.progress === 100) void updateWorkspace('/workspace').catch(() => {});
    } finally {
      if (requestEpoch === epoch.current) {
        resourceLocks.current.delete(resourceId);
        setPendingResources((previous) => ({ ...previous, [resourceId]: false }));
      }
    }
  }

  const selectors = useMemo(() => selectWorkspace(workspace), [workspace]);
  const closeAssistant = useCallback(() => setAssistant((previous) => ({ ...previous, open: false })), []);

  return (
    <LearnerContext.Provider value={{
      ...selectors,
      session,
      sessionError,
      restoreSession,
      externalSignIn: (idToken) => authenticate('external', {idToken}),
      signIn: (credentials) => authenticate('sign-in', credentials),
      signUp: (credentials) => authenticate('sign-up', credentials),
      signOut,
      identity,
      profile: workspace?.profile ?? null,
      goal: workspace?.goal ?? null,
      stats: workspace?.stats ?? EMPTY_STATS,
      recentEvents: workspace?.events ?? [],
      job,
      jobStarting,
      jobPollError,
      retryJobStatus,
      startOnboarding: (profile, goal) => startJob('/onboarding', { profile, goal }),
      recalculate: (feedback) => startJob('/recalculate', feedback ? { feedback } : {}),
      updateProfile: (body) => updateWorkspace('/profile', { method: 'PATCH', body }),
      dismissAdaptationBanner: () => updateWorkspace('/adaptation/dismiss', { method: 'PATCH' }),
      logStudySession: (minutes) => updateWorkspace('/study-sessions', { method: 'POST', body: { minutes } }),
      updateBranchStatus,
      pendingNodes,
      authenticatedApi,
      activateGoal: async (goalId) => {
        setAssistant(emptyAssistant);
        const saved=await updateWorkspace(`/goals/${encodeURIComponent(goalId)}/activate`,{method:'POST'});
        if(saved)setTrackedJob(null);
        return saved;
      },
      resourceUpdates,
      resourceRevision,
      pendingResources,
      patchResource,
      assistant,
      openAssistant: (draft = '', nodeId) => setAssistant({ open: true, draft, nodeId }),
      closeAssistant,
    }}>
      {children}
    </LearnerContext.Provider>
  );
}

export function useLearner() {
  const context = useContext(LearnerContext);
  if (!context) throw new Error('useLearner must be used within a LearnerProvider');
  return context;
}

