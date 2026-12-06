// Feed sources for AI Pulse. Add or remove a line to change what the app shows.
// category: news | tools | research | labs
export const SOURCES = [
  // AI news
  { name: 'TechCrunch', category: 'news', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { name: 'The Verge', category: 'news', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { name: 'VentureBeat', category: 'news', url: 'https://venturebeat.com/category/ai/feed/' },
  { name: 'MIT Tech Review', category: 'news', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed' },
  { name: 'Ars Technica', category: 'news', url: 'https://arstechnica.com/ai/feed/' },
  { name: 'Wired', category: 'news', url: 'https://www.wired.com/feed/tag/ai/latest/rss' },
  { name: 'AI News', category: 'news', url: 'https://www.artificialintelligence-news.com/feed/' },
  { name: 'The Decoder', category: 'news', url: 'https://the-decoder.com/feed/' },

  // Announcements straight from AI labs and companies
  { name: 'OpenAI', category: 'labs', url: 'https://openai.com/news/rss.xml' },
  { name: 'Google AI', category: 'labs', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Google DeepMind', category: 'labs', url: 'https://deepmind.google/blog/rss.xml' },
  { name: 'Hugging Face', category: 'labs', url: 'https://huggingface.co/blog/feed.xml' },
  { name: 'NVIDIA', category: 'labs', url: 'https://blogs.nvidia.com/feed/' },
  { name: 'AWS ML', category: 'labs', url: 'https://aws.amazon.com/blogs/machine-learning/feed/' },

  // New AI tools and launches
  { name: 'Product Hunt', category: 'tools', url: 'https://www.producthunt.com/feed?category=artificial-intelligence' },
  { name: 'Show HN', category: 'tools', url: 'https://hnrss.org/show?q=AI+OR+LLM+OR+GPT+OR+agent&points=15' },
  { name: 'GitHub Trending', category: 'tools', url: 'https://mshibanami.github.io/GitHubTrendingRSS/daily/python.xml', filter: /\b(ai|llm|gpt|agent|model|diffusion|rag|ml|neural|transformer|inference|whisper|vision)\b/i },

  // Research
  { name: 'arXiv cs.AI', category: 'research', url: 'https://rss.arxiv.org/rss/cs.AI', limit: 12 },
  { name: 'arXiv cs.CL', category: 'research', url: 'https://rss.arxiv.org/rss/cs.CL', limit: 8 },
  { name: 'BAIR Blog', category: 'research', url: 'https://bair.berkeley.edu/blog/feed.xml' },
];
