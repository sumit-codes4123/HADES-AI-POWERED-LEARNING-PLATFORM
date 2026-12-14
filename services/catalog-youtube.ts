import type { Resource } from './catalog-content.ts';

type SearchItem = {
  id?: { kind?: string; videoId?: string; playlistId?: string };
  snippet?: { title?: string; channelTitle?: string };
};

type VideoItem = { id?: string; contentDetails?: { duration?: string } };

const entities = new Map([
  ['amp', '&'], ['quot', '"'], ['apos', "'"], ['lt', '<'], ['gt', '>'], ['nbsp', ' '],
]);

function providerText(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (!entity.startsWith('#')) return entities.get(entity) ?? match;
    const hex = entity[1].toLowerCase() === 'x';
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) return String.fromCodePoint(code);
    return '\uFFFD';
  }).replace(/[\p{Cc}\s]+/gu, ' ').trim();
}

async function youtubeItems<T>(endpoint: string, params: Record<string, string>, key: string, signal: AbortSignal) {
  const url = new URL(`https://youtube.googleapis.com/youtube/v3/${endpoint}`);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { headers: { 'X-Goog-Api-Key': key }, signal, redirect: 'error' });
  if (!response.ok) throw new Error('YouTube request failed.');
  const result = await response.json();
  if (!Array.isArray(result?.items)) throw new Error('Invalid YouTube response.');
  return result.items as T[];
}

function videoDuration(duration?: string) {
  const parts = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration ?? '');
  if (!parts) return 'Duration unavailable';
  const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = parts;
  const totalHours = Number(days) * 24 + Number(hours);
  const labels = [totalHours && `${totalHours}h`, Number(minutes) && `${minutes}m`, Number(seconds) && `${seconds}s`];
  return labels.filter(Boolean).join(' ') || 'Duration unavailable';
}

export async function searchYouTube(topic: string, level: string, language: string, key: string) {
  const signal = AbortSignal.timeout(7_000);
  const query = topic.replace(/\||(^|\s)-(?=\S)/g, '$1 ');
  const q = [query.trim(), level.toLowerCase(), language === 'en' ? 'tutorial' : ''].filter(Boolean).join(' ');
  const items = await youtubeItems<SearchItem>('search', {
    part: 'snippet', type: 'video,playlist', order: 'relevance', safeSearch: 'moderate',
    maxResults: '12', q, relevanceLanguage: language,
    fields: 'items(id(kind,videoId,playlistId),snippet(title,channelTitle))',
  }, key, signal);

  const resources = new Map<string, Resource>();
  const videos = new Map<string, Resource>();
  for (const item of items) {
    const kind = item?.id?.kind;
    if (kind !== 'youtube#playlist' && kind !== 'youtube#video') continue;
    const isPlaylist = kind === 'youtube#playlist';
    const providerId = isPlaylist ? item.id?.playlistId : item.id?.videoId;
    const title = providerText(item.snippet?.title);
    if (typeof providerId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(providerId) || !title) continue;

    const id = `youtube-${isPlaylist ? 'playlist' : 'video'}-${providerId}`;
    if (resources.has(id)) continue;
    const channel = providerText(item.snippet?.channelTitle);
    const resource: Resource = {
      id, title, provider: 'YouTube', format: 'video', type: isPlaylist ? 'Playlist' : 'Video',
      duration: isPlaylist ? 'Varies by video' : 'Duration unavailable', difficulty: 'Unspecified',
      url: isPlaylist ? `https://www.youtube.com/playlist?list=${providerId}` : `https://www.youtube.com/watch?v=${providerId}`,
      whyRecommended: channel ? `Found by YouTube search. Published by ${channel}.` : 'Found by YouTube search.',
      skillsCovered: [],
    };
    resources.set(id, resource);
    if (!isPlaylist) videos.set(providerId, resource);
  }

  if (videos.size > 0) {
    // Duration enrichment is optional when the search itself has succeeded.
    const details = await youtubeItems<VideoItem>('videos', {
      part: 'contentDetails', id: [...videos.keys()].join(','), fields: 'items(id,contentDetails(duration))',
    }, key, signal).catch((): VideoItem[] => []);
    for (const item of details) {
      const resource = videos.get(item?.id ?? '');
      if (resource) resource.duration = videoDuration(item.contentDetails?.duration);
    }
  }
  return [...resources.values()];
}
