export type Resource = {
  id: string;
  title: string;
  provider: string;
  format: 'article' | 'interactive' | 'video';
  type: string;
  duration: string;
  difficulty: string;
  url: string;
  whyRecommended: string;
  skillsCovered: string[];
};

type Node = {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  prerequisites: string[];
  optional?: boolean;
  kind?: string;
};

type Template = {
  title: string;
  referenceUrl: string;
  phases: { id: string; title: string; nodes: Node[] }[];
};

const foundations: Template['phases'][number] = {
  id: 'web-foundations',
  title: 'Web Foundations',
  nodes: [
    { id: 'http', title: 'The Web and HTTP', summary: 'Trace a browser request from a URL to an HTTP response and inspect it in developer tools.', minutes: 45, prerequisites: [] },
    { id: 'git', title: 'Git and Version Control', summary: 'Track a small project, review changes, and merge a branch.', minutes: 90, prerequisites: [] },
    { id: 'html', title: 'Semantic HTML', summary: 'Structure a page with landmarks, headings, links, and a labeled form.', minutes: 90, prerequisites: ['http'] },
    { id: 'css', title: 'Responsive CSS', summary: 'Build a layout with the box model, Flexbox, Grid, and responsive breakpoints.', minutes: 120, prerequisites: ['html'] },
    { id: 'javascript', title: 'JavaScript', summary: 'Use functions, arrays, modules, DOM events, and asynchronous requests in a browser.', minutes: 180, prerequisites: ['html'] },
  ],
};

const frontend: Template['phases'][number] = {
  id: 'frontend',
  title: 'Frontend Development',
  nodes: [
    { id: 'accessibility', title: 'Web Accessibility', summary: 'Test a page with a keyboard and improve focus, form labels, and color contrast.', minutes: 90, prerequisites: ['html', 'css'] },
    { id: 'react', title: 'React', summary: 'Build reusable components and handle state, forms, loading, and errors.', minutes: 180, prerequisites: ['css', 'javascript'] },
    { id: 'typescript', title: 'TypeScript', summary: 'Type component props and API responses, then narrow values before using them.', minutes: 120, prerequisites: ['javascript'], optional: true },
    { id: 'browser-testing', title: 'Browser Testing', summary: 'Automate a realistic user flow, including an error state, in Playwright.', minutes: 120, prerequisites: ['react', 'accessibility'] },
  ],
};

const fullStackTemplate: Template = {
  title: 'Full Stack Developer',
  referenceUrl: 'https://roadmap.sh/full-stack',
  phases: [foundations, frontend, {
    id: 'backend',
    title: 'Backend and Data',
    nodes: [
      { id: 'nodejs', title: 'Node.js', summary: 'Run JavaScript on the server and handle HTTP requests with asynchronous I/O.', minutes: 120, prerequisites: ['javascript', 'http'] },
      { id: 'rest-api', title: 'REST API Design', summary: 'Build resource endpoints with input validation, status codes, and clear errors.', minutes: 150, prerequisites: ['nodejs'] },
      { id: 'postgresql', title: 'PostgreSQL and SQL', summary: 'Model related tables, query them with joins, and make related writes atomic.', minutes: 180, prerequisites: ['nodejs'] },
      { id: 'authentication', title: 'Authentication and Authorization', summary: 'Protect state changes with authenticated sessions and ownership checks.', minutes: 120, prerequisites: ['rest-api', 'postgresql'] },
    ],
  }, {
    id: 'ship-full-stack',
    title: 'Build and Ship',
    nodes: [
      { id: 'full-stack-project', title: 'Full Stack Project', summary: 'Build a small app with accessible screens, a persistent API, and tests for its primary workflow.', minutes: 300, prerequisites: ['browser-testing', 'authentication'], kind: 'project' },
      { id: 'deployment', title: 'CI and Deployment', summary: 'Run checks on every change and deploy with environment configuration and a health check.', minutes: 120, prerequisites: ['git', 'full-stack-project'] },
    ],
  }],
};

const frontendTemplate: Template = {
  title: 'Frontend Developer',
  referenceUrl: 'https://roadmap.sh/frontend',
  phases: [foundations, frontend, {
    id: 'ship-frontend',
    title: 'Build and Ship',
    nodes: [
      { id: 'frontend-project', title: 'Frontend Project', summary: 'Ship a responsive app that consumes a public API and handles loading, empty, and error states.', minutes: 240, prerequisites: ['git', 'browser-testing'], kind: 'project' },
    ],
  }],
};

const templates = new Map([
  ...['full stack', 'full stack developer', 'full stack development', 'full stack engineer',
    'full stack web developer', 'full stack web development', 'full stack software developer',
    'web developer', 'web development', 'web dev', 'web engineer'].map(goal => [goal, fullStackTemplate] as const),
  ...['frontend', 'frontend developer', 'frontend development', 'frontend engineer',
    'frontend web developer', 'frontend web development', 'frontend web engineer'].map(goal => [goal, frontendTemplate] as const),
]);

export function findTemplate(goal: string) {
  const alias = goal.normalize('NFKC').toLowerCase().replace(/[-_\p{Pd}]+/gu, ' ').trim()
    .replace(/\s+/g, ' ').replace(/\bfront end\b/g, 'frontend').replace(/\bfullstack\b/g, 'full stack');
  return templates.get(alias) ?? null;
}

export const curatedResources: Resource[] = [
  {
    id: 'mdn-javascript-guide', title: 'JavaScript Guide', provider: 'MDN Web Docs',
    format: 'article', type: 'Guide', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    whyRecommended: 'Read explanations of functions, objects, promises, and modules alongside worked examples.',
    skillsCovered: ['JavaScript', 'Functions', 'Promises', 'Modules'],
  },
  {
    id: 'javascript-info-function-basics', title: 'Practice writing JavaScript functions', provider: 'The Modern JavaScript Tutorial',
    format: 'interactive', type: 'Exercises', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://javascript.info/function-basics#tasks',
    whyRecommended: 'Write functions for the end-of-lesson tasks, then compare your approach with the solutions.',
    skillsCovered: ['JavaScript', 'Functions'],
  },
  {
    id: 'git-intro-videos', title: 'Git introductory videos', provider: 'Git',
    format: 'video', type: 'Video series', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://git-scm.com/videos', whyRecommended: 'Watch short demonstrations of version control and everyday Git workflows.',
    skillsCovered: ['Git', 'Version Control'],
  },
  {
    id: 'cs50-web', title: 'Web Programming with Python and JavaScript', provider: 'Harvard CS50',
    format: 'video', type: 'Lecture series', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://cs50.harvard.edu/web/2020/', whyRecommended: 'Choose the lecture matching your topic and practice with its accompanying project.',
    skillsCovered: ['HTML', 'CSS', 'Git', 'JavaScript', 'SQL', 'Web Development', 'Frontend', 'Backend'],
  },
  {
    id: 'mdn-web-development', title: 'Learn Web Development', provider: 'MDN Web Docs',
    format: 'interactive', type: 'Learning Path', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development',
    whyRecommended: 'Follow a guided sequence of lessons and exercises for building websites.',
    skillsCovered: ['Web Development', 'Frontend Development', 'HTML', 'CSS', 'JavaScript'],
  },
  {
    id: 'helsinki-full-stack-open', title: 'Full Stack Open', provider: 'University of Helsinki',
    format: 'interactive', type: 'Course', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://fullstackopen.com/en/',
    whyRecommended: 'Build and test web applications through exercises that connect React clients to Node.js backends.',
    skillsCovered: ['Full Stack Development', 'Web Development', 'React', 'Node.js', 'REST API'],
  },
  {
    id: 'mdn-http-overview', title: 'Overview of HTTP', provider: 'MDN Web Docs',
    format: 'article', type: 'Guide', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview',
    whyRecommended: 'Use the request and response examples to see how a browser exchanges data with a server.',
    skillsCovered: ['HTTP', 'Web Foundations', 'Web Requests', 'Client-Server Architecture'],
  },
  {
    id: 'pro-git-basics', title: 'Pro Git — Git Basics', provider: 'Git',
    format: 'article', type: 'Book Chapter', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://git-scm.com/book/en/v2/Git-Basics-Getting-a-Git-Repository',
    whyRecommended: 'Set up a repository and practice the commands used during everyday development.',
    skillsCovered: ['Git', 'Version Control', 'Repositories', 'Commits'],
  },
  {
    id: 'mdn-semantic-html', title: 'Structuring Content with HTML', provider: 'MDN Web Docs',
    format: 'interactive', type: 'Learning Module', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content',
    whyRecommended: 'Practice structuring a page with meaningful elements, links, and accessible markup.',
    skillsCovered: ['Semantic HTML', 'HTML', 'Forms', 'Web Accessibility'],
  },
  {
    id: 'mdn-css-layout', title: 'CSS Layout', provider: 'MDN Web Docs',
    format: 'interactive', type: 'Learning Module', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout',
    whyRecommended: 'Use layout exercises to practice Flexbox, Grid, and responsive design.',
    skillsCovered: ['Responsive CSS', 'CSS', 'Flexbox', 'Grid', 'Responsive Design'],
  },
  {
    id: 'mdn-javascript', title: 'Dynamic Scripting with JavaScript', provider: 'MDN Web Docs',
    format: 'interactive', type: 'Learning Module', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting',
    whyRecommended: 'Practice JavaScript fundamentals and apply them to interactive browser features.',
    skillsCovered: ['JavaScript', 'DOM', 'Browser Events', 'Fetch API'],
  },
  {
    id: 'w3c-web-accessibility', title: 'Introduction to Web Accessibility', provider: 'W3C WAI',
    format: 'article', type: 'Guide', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/',
    whyRecommended: 'Use the examples to identify barriers and understand how accessibility standards address them.',
    skillsCovered: ['Web Accessibility', 'A11y', 'WCAG', 'Accessible Design'],
  },
  {
    id: 'react-quick-start', title: 'React Quick Start', provider: 'React',
    format: 'interactive', type: 'Tutorial', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://react.dev/learn',
    whyRecommended: 'Edit runnable examples while learning components, event handling, and state.',
    skillsCovered: ['React', 'JSX', 'Components', 'State Management'],
  },
  {
    id: 'typescript-handbook', title: 'The TypeScript Handbook', provider: 'TypeScript',
    format: 'article', type: 'Handbook', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    whyRecommended: 'Work through practical examples of everyday types, narrowing, and generics.',
    skillsCovered: ['TypeScript', 'Type Narrowing', 'Generics'],
  },
  {
    id: 'nodejs-introduction', title: 'Introduction to Node.js', provider: 'Node.js',
    format: 'article', type: 'Guide', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://nodejs.org/learn/getting-started/introduction-to-nodejs',
    whyRecommended: 'Run a small HTTP server while learning how JavaScript runs outside the browser.',
    skillsCovered: ['Node.js', 'Backend Development', 'HTTP Server', 'Asynchronous I/O'],
  },
  {
    id: 'express-routing', title: 'Express Routing', provider: 'Express',
    format: 'article', type: 'Guide', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://expressjs.com/en/guide/routing.html',
    whyRecommended: 'Use the route and middleware examples to structure API endpoints.',
    skillsCovered: ['REST API Design', 'REST API', 'Express', 'Node.js', 'Routing', 'Middleware'],
  },
  {
    id: 'postgresql-sql-tutorial', title: 'The SQL Language', provider: 'PostgreSQL',
    format: 'article', type: 'Tutorial', duration: 'Self-paced', difficulty: 'Beginner',
    url: 'https://www.postgresql.org/docs/current/tutorial-sql.html',
    whyRecommended: 'Practice creating tables and writing queries, joins, and updates in PostgreSQL.',
    skillsCovered: ['PostgreSQL', 'SQL', 'Relational Databases', 'Joins'],
  },
  {
    id: 'owasp-authentication', title: 'Authentication Cheat Sheet', provider: 'OWASP',
    format: 'article', type: 'Reference', duration: 'Self-paced', difficulty: 'Advanced',
    url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html',
    whyRecommended: 'Check authentication decisions against guidance on passwords, sessions, and account recovery.',
    skillsCovered: ['Authentication', 'Session Management', 'Password Security'],
  },
  {
    id: 'playwright-getting-started', title: 'Getting Started with Playwright', provider: 'Playwright',
    format: 'article', type: 'Tutorial', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://playwright.dev/docs/intro',
    whyRecommended: 'Set up Playwright and run a first browser test across supported browsers.',
    skillsCovered: ['Browser Testing', 'End-to-End Testing', 'Playwright'],
  },
  {
    id: 'github-actions-quickstart', title: 'Quickstart for GitHub Actions', provider: 'GitHub Docs',
    format: 'article', type: 'Tutorial', duration: 'Self-paced', difficulty: 'Intermediate',
    url: 'https://docs.github.com/en/actions/get-started/quickstart',
    whyRecommended: 'Create a workflow and inspect its logs before automating your project checks.',
    skillsCovered: ['CI and Deployment', 'CI/CD', 'Continuous Integration', 'GitHub Actions', 'Deployment'],
  },
];
