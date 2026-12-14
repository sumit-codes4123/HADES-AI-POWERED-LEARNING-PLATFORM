import type { Resource } from './catalog-content.ts';

type Topic = {
  reading: string; practice: string[]; playlist?: boolean; videoId: string; videoTitle: string;
  search: string; matches: RegExp;
};

export const roadmapResources: Record<string, Topic> = {
  'Frontend Project': {
    reading: 'mdn-using-fetch',
    practice: ['frontend-mentor-weather-app'],
    videoId: 'lY-ChNK3lB4',
    videoTitle: 'Frontend Mentor Challenge | Weather App',
    search: 'Frontend Mentor weather app Open Meteo JavaScript project',
    matches: /weather app/i,
  },
  'The Web and HTTP': { reading: 'mdn-http-overview', practice: ['devtools-network'], videoId: 'iYM2zFP3Zn0', videoTitle: 'HTTP Crash Course & Exploration', search: 'HTTP requests responses web protocol', matches: /\bhttps?\b/i },
  'Git and Version Control': { reading: 'pro-git-basics', practice: ['git-branching'], videoId: 'Uszj_k0DGsg', videoTitle: 'Git for Professionals', search: 'Git version control branches commits', matches: /\bgit(?:hub)?\b/i },
  'Semantic HTML': { reading: 'mdn-semantics', practice: ['mdn-semantic-html'], videoId: 'bOUhq46fd5g', videoTitle: 'Why and When to Use Semantic HTML Elements', search: 'semantic HTML elements landmarks', matches: /semantic/i },
  'Responsive CSS': { reading: 'mdn-responsive', practice: ['mdn-css-layout'], videoId: 'n9yI6fjkrfE', videoTitle: 'Responsive CSS Media Queries', search: 'responsive CSS media queries layout', matches: /responsive|media quer|container quer/i },
  JavaScript: { reading: 'mdn-javascript-guide', practice: ['javascript-info-function-basics','mdn-web-development','mdn-javascript'], videoId: 'R9I85RhI7Cg', videoTitle: 'Advanced JavaScript Crash Course', search: 'JavaScript programming', matches: /javascript|\bjs\b/i },
  'Web Accessibility': { reading: 'w3c-web-accessibility', practice: ['wai-easy-checks'], videoId: 'VyWRmepESoQ', videoTitle: 'Web Accessibility Tutorial (A11y)', search: 'web accessibility WCAG keyboard HTML', matches: /a11y|accessib|wcag|screen reader|aria/i },
  React: { reading: 'react-thinking', practice: ['react-quick-start'], videoId: 'HOOFQjKyQok', videoTitle: 'React System Design: Frontend Architecture', search: 'React.js components hooks frontend programming', matches: /\breact(?:js)?\b/i },
  TypeScript: { reading: 'typescript-handbook', practice: ['ts-playground'], videoId: 'bnTAOB3P6nM', videoTitle: 'Learn Advanced TypeScript in 25 Minutes', search: 'TypeScript programming types', matches: /typescript/i },
  'Browser Testing': { reading: 'playwright-getting-started', practice: ['playwright-writing'], videoId: 'WwOL6XhLDhQ', videoTitle: 'Playwright Cross Browser Testing', search: 'Playwright end to end browser testing JavaScript', matches: /playwright|cross.browser testing|end.to.end test/i },
  'Node.js': { reading: 'nodejs-introduction', practice: ['helsinki-node'], playlist: true, videoId: 'PLC3y8-rFHvwh8shCMHFA5kWxD9PaPwxaY', videoTitle: 'Node.js Tutorial', search: 'Node.js server programming', matches: /\bnode(?:[. -]?js)?\b/i },
  'REST API Design': { reading: 'rest-design', practice: ['helsinki-node'], videoId: '7nm1pYuKAhY', videoTitle: 'REST API Design and Implementation Best Practices', search: 'REST API design endpoints resources HTTP', matches: /rest(?:ful)?\s*api|api design|design.{0,18}apis?/i },
  'PostgreSQL and SQL': { reading: 'postgresql-sql-tutorial', practice: ['postgres-exercises'], videoId: 'chz_g0VfP4U', videoTitle: 'Learn PostgreSQL in 40 Minutes', search: 'PostgreSQL SQL joins queries', matches: /postgres|\bsql\b/i },
  'Authentication and Authorization': { reading: 'owasp-authentication', practice: ['helsinki-login'], videoId: 'A95rliroC8Q', videoTitle: 'Authentication and authorization for backend engineers', search: 'web application authentication authorization sessions roles', matches: /authenticat|authori[sz]|\bauth\b|oauth|\bjwt\b/i },
  'Full Stack Project': { reading: 'cs50-capstone', practice: ['helsinki-full-stack-open'], videoId: '_1P0Uqk50Ps', videoTitle: 'FastAPI and React Full Stack Project', search: 'build full stack web application project frontend backend', matches: /full[ -]?stack|mern/i },
  'CI and Deployment': { reading: 'github-actions-quickstart', practice: ['helsinki-ci'], videoId: 'y7S2oSjJ8PA', videoTitle: 'Deploy a Node.js Application with GitHub Actions', search: 'CI/CD pipeline deployment GitHub Actions', matches: /ci\s*[\/ -]\s*cd|github actions|deployment pipeline|continuous (integration|deployment)/i },
};

function resource(id: string, format: 'article' | 'interactive', title: string, provider: string, url: string, whyRecommended: string, topic: string): Resource {
  return { id, format, title, provider, url, whyRecommended, skillsCovered: [topic], type: format === 'article' ? 'Guide' : 'Practice', duration: 'Self-paced', difficulty: 'Unspecified' };
}

export const supplementalResources = [
  resource('airflow-schedules', 'article', 'Airflow DAG scheduling and catchup', 'Apache Airflow',
    'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/dag-run.html',
    'Read how data intervals, schedules and catchup determine which DAG runs are created.', 'Airflow DAG Scheduling'),
  resource('spark-dataframes', 'article', 'Spark SQL and DataFrames', 'Apache Spark',
    'https://spark.apache.org/docs/latest/sql-programming-guide.html',
    'Learn how Spark represents structured data and evaluates DataFrame queries.', 'Spark DataFrames'),
  resource('kafka-streams', 'article', 'Kafka Streams concepts', 'Apache Kafka',
    'https://kafka.apache.org/documentation/streams/core-concepts',
    'Study event streams, processing topologies and stateful transformations.', 'Kafka Streams'),
  resource('mdn-using-fetch', 'article', 'Using the Fetch API', 'MDN Web Docs',
    'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch',
    'Fetch forecast data, check HTTP response status, and handle failed requests.', 'Frontend Project'),
  resource('frontend-mentor-weather-app', 'interactive', 'Build a responsive weather app', 'Frontend Mentor',
    'https://github.com/frontendmentorio/weather-app',
    'Build a responsive forecast UI with Open-Meteo. Add loading, no-results, and error states before shipping it.', 'Frontend Project'),
  resource('devtools-network','interactive','Inspect network activity','Chrome for Developers','https://developer.chrome.com/docs/devtools/network','Follow the walkthrough and inspect HTTP headers and responses in your browser.','HTTP'),
  resource('git-branching','interactive','Learn Git Branching','Learn Git Branching','https://learngitbranching.js.org/','Solve branch and merge challenges in a visual Git simulator.','Git'),
  resource('mdn-semantics','article','Semantics in HTML','MDN Web Docs','https://developer.mozilla.org/en-US/docs/Glossary/Semantics','Read how semantic elements communicate the meaning of a page.','Semantic HTML'),
  resource('mdn-responsive','article','Responsive web design','MDN Web Docs','https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout/Responsive_Design','Study flexible layouts and media queries for different viewport sizes.','Responsive CSS'),
  resource('wai-easy-checks','interactive','Check a page for accessibility','W3C WAI','https://www.w3.org/WAI/test-evaluate/easy-checks/','Test keyboard focus, headings and image alternatives on your own page.','Web Accessibility'),
  resource('react-thinking','article','Thinking in React','React','https://react.dev/learn/thinking-in-react','Learn to break a UI into components and decide where state belongs.','React'),
  resource('ts-playground','interactive','TypeScript Playground','TypeScript','https://www.typescriptlang.org/play','Edit types and inspect compiler feedback on your examples.','TypeScript'),
  resource('playwright-writing','interactive','Write your first browser tests','Playwright','https://playwright.dev/docs/writing-tests','Write and run tests with locators, actions and assertions.','Browser Testing'),
  resource('helsinki-node','interactive','Build a REST API with Node.js and Express','University of Helsinki','https://fullstackopen.com/en/part3/node_js_and_express','Implement phonebook endpoints and test their HTTP responses.','Node.js'),
  resource('rest-design','article','RESTful web API design','Microsoft Learn','https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-design','Design resources, routes and response codes for an HTTP API.','REST API Design'),
  resource('postgres-exercises','interactive','PostgreSQL Exercises','PGExercises','https://pgexercises.com/','Write queries against a sample database and check the results.','PostgreSQL'),
  resource('helsinki-login','interactive','Implement token authentication','University of Helsinki','https://fullstackopen.com/en/part4/token_authentication','Implement a login endpoint and restrict writes to authenticated owners.','Authentication'),
  resource('cs50-capstone','article','Capstone project specification','Harvard CS50','https://cs50.harvard.edu/web/2020/projects/final/capstone/','Read the requirements for a working web application and plan your project.','Full Stack Project'),
  resource('helsinki-ci','interactive','Build a deployment pipeline','University of Helsinki','https://fullstackopen.com/en/part11','Automate checks and deployment for an application using GitHub Actions.','CI and Deployment'),
];

export function fallbackVideo(topic: string, config: Topic): Resource {
  const playlist = config.playlist;
  const id = config.videoId;
  return { id: 'youtube-' + (playlist ? 'playlist-' : 'video-') + id, provider: 'YouTube', format: 'video',
    type: playlist ? 'Playlist' : 'Video', title: config.videoTitle, difficulty: 'Unspecified',
    url: 'https://www.youtube.com/' + (playlist ? 'playlist?list=' : 'watch?v=') + id, duration: 'Self-paced',
    whyRecommended: 'Selected for the ' + topic + ' topic.', skillsCovered: [topic] };
}
