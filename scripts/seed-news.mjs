// Seeds the Phase 8 News surface so /news isn't empty in fresh envs:
//   - News articles + featured/editorial flags
//   - FundingTicker entries
//   - NewsSource registry (RSS poll targets)
//   - WeeklyLeaderboard (pre-computed for "this week")
//   - One published EditorialPiece
// Usage: npm run seed:news
import "./polyfill.js";
import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import mongoose from "mongoose";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(__dirname, "..", ".env.local");
if (existsSync(envFile)) loadEnv({ path: envFile });

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/dwindle";

const NewsSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    summary: String,
    source: String,
    sourceUrl: String,
    imageUrl: String,
    category: String,
    sector: String,
    tags: { type: [String], default: [] },
    geo: { type: String, default: "global" },
    isFeatured: { type: Boolean, default: false },
    isEditorial: { type: Boolean, default: false },
    author: String,
    readMinutes: Number,
    publishedAt: { type: Date, default: Date.now },
    urlHash: String,
    titleHash: String,
  },
  { timestamps: true }
);

const TickerSchema = new mongoose.Schema(
  {
    company: { type: String, required: true },
    amount: String,
    amountUsd: Number,
    round: String,
    sector: String,
    geo: { type: String, default: "global" },
    isManual: { type: Boolean, default: false },
    publishedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const SourceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    url: { type: String, required: true },
    category: String,
    geo: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const LeaderboardSchema = new mongoose.Schema(
  {
    weekKey: { type: String, required: true, unique: true },
    weekStart: Date,
    weekEnd: Date,
    entries: { type: Array, default: [] },
  },
  { timestamps: true }
);

const EditorialSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    subtitle: String,
    body: String,
    tags: { type: [String], default: [] },
    geo: { type: String, default: "global" },
    authorName: String,
    status: { type: String, default: "draft" },
    publishedAt: Date,
    publishAt: Date,
    slug: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

const SOURCES_DEFAULT = [
  { name: "TechCrunch", url: "https://techcrunch.com/feed/", category: "global", geo: "global" },
  { name: "YourStory", url: "https://yourstory.com/feed", category: "india", geo: "india" },
  { name: "Inc42", url: "https://inc42.com/feed/", category: "india", geo: "india" },
  { name: "Reuters Tech", url: "https://www.reutersagency.com/feed/?best-topics=tech", category: "global", geo: "global" },
  { name: "The Information", url: "https://www.theinformation.com/feed", category: "global", geo: "global" },
  { name: "Crunchbase News", url: "https://news.crunchbase.com/feed/", category: "funding", geo: "global" },
];

const SOURCES = ["Reuters", "TechCrunch", "Bloomberg", "Inc42", "YourStory", "The Information"];
const CATEGORIES = ["funding", "policy", "deep-tech", "india", "global", "opinion"];
const TEMPLATES = [
  ["{co} raises ${amt} {round}", "The round was led by {lead}, with participation from existing investors."],
  ["{co} announces new {sector} platform", "Targeting enterprise customers across {region}."],
  ["{regulator} proposes new {topic} framework", "The draft regulations would affect {sector} startups operating in {region}."],
  ["{co} reaches {milestone} milestone", "The company has crossed {milestone} as it pushes toward profitability."],
];
const COMPANIES = ["Anthropic", "Mistral", "Razorpay", "Zepto", "Stripe", "OpenAI", "QuantumLeap", "AuraPay", "Lumina", "NovaSpace"];
const LEADS = ["Sequoia", "Andreessen Horowitz", "Tiger Global", "Lightspeed", "Accel"];
const ROUNDS = ["Seed", "Series A", "Series B", "Series C", "Bridge"];
const AMOUNTS = ["$5M", "$15M", "$40M", "$100M", "$250M", "$1B"];
const SECTORS = ["FinTech", "DeepTech", "SaaS", "ClimateTech", "HealthTech", "AI/ML"];
const REGIONS = ["India", "EU", "US", "Southeast Asia"];
const REGULATORS = ["SEBI", "RBI", "EU Commission", "FTC"];
const TOPICS = ["AI safety", "data residency", "crypto", "open banking"];
const MILESTONES = ["100k MAU", "$10M ARR", "1M users", "10k paying customers"];

function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}
function fill(t) {
  return t
    .replaceAll("{co}", pick(COMPANIES))
    .replaceAll("{amt}", pick(AMOUNTS))
    .replaceAll("{round}", pick(ROUNDS))
    .replaceAll("{lead}", pick(LEADS))
    .replaceAll("{sector}", pick(SECTORS))
    .replaceAll("{region}", pick(REGIONS))
    .replaceAll("{regulator}", pick(REGULATORS))
    .replaceAll("{topic}", pick(TOPICS))
    .replaceAll("{milestone}", pick(MILESTONES));
}

function amountToUsd(s) {
  const m = String(s).match(/\$?\s*([\d.]+)\s*([MBK]?)/i);
  if (!m) return 0;
  const n = Number(m[1]);
  const u = (m[2] || "").toUpperCase();
  return u === "B" ? n * 1e9 : u === "M" ? n * 1e6 : u === "K" ? n * 1e3 : n;
}

function hash(s) {
  return createHash("sha1").update(s).digest("hex");
}

function isoWeekKey(d) {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function weekBounds(d) {
  const date = new Date(d);
  const day = date.getUTCDay() || 7;
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (day - 1));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

async function main() {
  await mongoose.connect(MONGODB_URI);
  const News = mongoose.models.News || mongoose.model("News", NewsSchema);
  const Ticker = mongoose.models.FundingTicker || mongoose.model("FundingTicker", TickerSchema);
  const Source = mongoose.models.NewsSource || mongoose.model("NewsSource", SourceSchema);
  const Leaderboard =
    mongoose.models.WeeklyLeaderboard || mongoose.model("WeeklyLeaderboard", LeaderboardSchema);
  const Editorial =
    mongoose.models.EditorialPiece || mongoose.model("EditorialPiece", EditorialSchema);

  await News.deleteMany({});
  await Ticker.deleteMany({});

  // Sources — upsert so existing ones aren't blown away.
  for (const s of SOURCES_DEFAULT) {
    await Source.updateOne({ name: s.name }, { $setOnInsert: { ...s, isActive: true } }, { upsert: true });
  }

  // News items
  const articles = [];
  for (let i = 0; i < 50; i++) {
    const [titleT, bodyT] = pick(TEMPLATES);
    const title = fill(titleT);
    const cat = pick(CATEGORIES);
    const sector = pick(SECTORS);
    const region = pick(REGIONS);
    const geo = region === "India" ? "india" : "global";
    const fakeUrl = `https://example.com/news/${Date.now()}-${i}-${title.toLowerCase().replace(/\s+/g, "-").slice(0, 60)}`;
    articles.push({
      title,
      summary: fill(bodyT),
      source: pick(SOURCES),
      sourceUrl: fakeUrl,
      category: cat,
      sector,
      tags: [sector, region],
      geo,
      author: pick(["Elena Rostova", "Marcus Vance", "Priya Sharma", "David Chen"]),
      readMinutes: 3 + Math.floor(Math.random() * 8),
      publishedAt: new Date(Date.now() - Math.floor(Math.random() * 14 * 86_400_000)),
      urlHash: hash(fakeUrl),
      titleHash: hash(title.toLowerCase()),
    });
  }
  articles[0].isFeatured = true;
  articles[1].isEditorial = true;
  await News.insertMany(articles);

  // Funding ticker — recent week
  const ticker = [];
  for (let i = 0; i < 15; i++) {
    const company = pick(COMPANIES);
    const amount = pick(AMOUNTS);
    const round = pick(ROUNDS);
    ticker.push({
      company,
      amount,
      amountUsd: amountToUsd(amount),
      round,
      geo: Math.random() < 0.5 ? "india" : "global",
      publishedAt: new Date(Date.now() - Math.floor(Math.random() * 7 * 86_400_000)),
    });
  }
  await Ticker.insertMany(ticker);

  // Weekly leaderboard pre-compute for the current week
  const { start, end } = weekBounds(new Date());
  const lbEntries = [...ticker]
    .sort((a, b) => b.amountUsd - a.amountUsd)
    .slice(0, 10)
    .map((t, i) => ({
      rank: i + 1,
      company: t.company,
      amount: t.amount,
      amountUsd: t.amountUsd,
      round: t.round,
      sector: t.sector ?? "",
      geo: t.geo,
    }));
  await Leaderboard.updateOne(
    { weekKey: isoWeekKey(start) },
    { $set: { weekStart: start, weekEnd: end, entries: lbEntries } },
    { upsert: true }
  );

  // One sample editorial — published
  await Editorial.updateOne(
    { slug: "welcome-to-dwindle" },
    {
      $set: {
        title: "Why the next decade of startup capital looks nothing like the last",
        subtitle: "Distribution beats novelty. Here's the playbook.",
        body: `## The setup\n\nFor most of the last cycle, raising capital was easier than finding distribution. That's flipped.\n\n## What works now\n\n- Bottoms-up GTM with a clear ICP\n- Embedded finance partnerships\n- Founders who write\n\n## What to do this week\n\nTalk to ten customers. Ship one feature. Publish one essay.`,
        tags: ["Opinion", "Strategy"],
        geo: "global",
        authorName: "Marcus Vance",
        status: "published",
        publishedAt: new Date(),
      },
    },
    { upsert: true }
  );

  console.log(
    `Seeded ${articles.length} news, ${ticker.length} ticker entries, ${lbEntries.length} leaderboard ranks, ${SOURCES_DEFAULT.length} sources, 1 editorial.`
  );
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
