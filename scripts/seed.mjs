// Seeds demo users (1 per role × a few), startups, and posts.
// Usage: npm run seed
import "./polyfill.js";
import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(__dirname, "..", ".env.local");
if (existsSync(envFile)) loadEnv({ path: envFile });

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/dwindle";
const PASSWORD = process.env.SEED_PASSWORD || "Dwindle!2026";

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    name: { type: String, required: true },
    passwordHash: String,
    avatarUrl: String,
    role: { type: String, enum: ["founder", "investor", "lawyer", "ca"], required: true },
    verified: { type: Boolean, default: false },
    founder: { headline: String, bio: String, location: String, linkedin: String },
    investor: {
      firm: String,
      title: String,
      checkSizeMin: Number,
      checkSizeMax: Number,
      sectors: [String],
      stages: [String],
      accredited: Boolean,
      location: String,
      linkedin: String,
    },
    consultant: {
      specialization: [String],
      barRegistration: String,
      icaiNumber: String,
      yearsExperience: Number,
      pricingFrom: Number,
      bio: String,
      location: String,
    },
  },
  { timestamps: true }
);

const StartupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    tagline: String,
    description: String,
    sector: String,
    stage: String,
    geography: String,
    teamSize: Number,
    foundedYear: Number,
    founders: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    askAmount: Number,
    valuationCap: Number,
    roundType: String,
    visibility: { type: String, default: "public" },
    verified: { type: Boolean, default: false },
    problem: String,
    solution: String,
    traction: [String],
    highlights: [{ title: String, description: String }],
    milestones: [
      {
        title: String,
        description: String,
        targetDate: Date,
        status: { type: String, enum: ["planned", "in-progress", "achieved"], default: "planned" },
        achievedAt: Date,
        verifiedByInvestors: Number,
        proofUrl: String,
      },
    ],
    views: Number,
    interestedCount: { type: Number, default: 0 },
    savesCount: Number,
  },
  { timestamps: true }
);

const PostSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    startup: { type: mongoose.Schema.Types.ObjectId, ref: "Startup" },
    content: { type: String, required: true },
    mediaUrl: String,
    mediaType: String,
    hashtags: [String],
    reactionsCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    interestedCount: { type: Number, default: 0 },
    backedCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

async function main() {
  await mongoose.connect(MONGODB_URI);
  const User = mongoose.models.User || mongoose.model("User", UserSchema);
  const Startup = mongoose.models.Startup || mongoose.model("Startup", StartupSchema);
  const Post = mongoose.models.Post || mongoose.model("Post", PostSchema);

  await User.deleteMany({ email: /@dwindle\.demo$/ });
  const startupsToWipe = await Startup.find({ name: { $in: ["NexusAI", "QuantumLeap", "AuraPay", "NovaSpace", "Lumina"] } });
  if (startupsToWipe.length) await Startup.deleteMany({ _id: { $in: startupsToWipe.map((s) => s._id) } });
  const hash = await bcrypt.hash(PASSWORD, 12);

  const founders = await User.insertMany([
    {
      email: "alex@dwindle.demo",
      name: "Alex Rivers",
      role: "founder",
      verified: true,
      passwordHash: hash,
      founder: { headline: "Founder @ NexusAI", location: "Bangalore" },
    },
    {
      email: "sarah@dwindle.demo",
      name: "Sarah Jenkins",
      role: "founder",
      verified: true,
      passwordHash: hash,
      founder: { headline: "Building QuantumLeap", location: "Bangalore" },
    },
    {
      email: "maya@dwindle.demo",
      name: "Maya Krishnan",
      role: "founder",
      verified: false,
      passwordHash: hash,
      founder: { headline: "Founder @ Lumina", location: "Mumbai" },
    },
  ]);

  const investors = await User.insertMany([
    {
      email: "david@dwindle.demo",
      name: "David Chen",
      role: "investor",
      verified: true,
      passwordHash: hash,
      investor: { firm: "Nexus Ventures", title: "Partner", sectors: ["FinTech", "AI/ML"], stages: ["seed", "series-a"] },
    },
    {
      email: "elena@dwindle.demo",
      name: "Elena Rostova",
      role: "investor",
      verified: true,
      passwordHash: hash,
      investor: { firm: "Horizon", title: "Angel", sectors: ["DeepTech"] },
    },
    {
      email: "arjun@dwindle.demo",
      name: "Arjun Mehta",
      role: "investor",
      verified: true,
      passwordHash: hash,
      investor: { firm: "Vyom Capital", title: "Managing Partner", sectors: ["SaaS"] },
    },
  ]);

  const lawyers = await User.insertMany([
    {
      email: "priya@dwindle.demo",
      name: "Priya Sharma",
      role: "lawyer",
      verified: true,
      passwordHash: hash,
      consultant: {
        specialization: ["Incorporation", "Series A", "IP"],
        barRegistration: "DEL/1234/2015",
        yearsExperience: 8,
        pricingFrom: 15000,
        bio: "8+ years structuring deals for high-growth tech startups.",
      },
    },
    {
      email: "vikram@dwindle.demo",
      name: "Vikram Singh",
      role: "lawyer",
      verified: true,
      passwordHash: hash,
      consultant: {
        specialization: ["Trademarks", "Patents"],
        barRegistration: "MUM/4521/2014",
        yearsExperience: 10,
        pricingFrom: 20000,
        bio: "Patent attorney with 200+ trademark and 60+ patent filings.",
      },
    },
  ]);

  const cas = await User.insertMany([
    {
      email: "rahul@dwindle.demo",
      name: "Rahul Desai",
      role: "ca",
      verified: true,
      passwordHash: hash,
      consultant: {
        specialization: ["Tax Audit", "Compliance"],
        icaiNumber: "M/123456",
        yearsExperience: 9,
        pricingFrom: 8500,
        bio: "Helps 80+ startups stay compliant through Series B.",
      },
    },
    {
      email: "neha@dwindle.demo",
      name: "Neha Iyer",
      role: "ca",
      verified: false,
      passwordHash: hash,
      consultant: { specialization: ["Payroll", "GST"], icaiNumber: "M/889912", pricingFrom: 5000 },
    },
  ]);

  console.log(`Users: ${founders.length + investors.length + lawyers.length + cas.length}`);

  const startups = await Startup.insertMany([
    {
      name: "NexusAI",
      tagline: "Compliance OS for global enterprises.",
      sector: "FinTech",
      stage: "pre-seed",
      geography: "USA",
      teamSize: 5,
      foundedYear: 2023,
      owner: founders[0]._id,
      founders: [founders[0]._id],
      askAmount: 15_000_000,
      valuationCap: 80_000_000,
      visibility: "public",
      verified: true,
      problem: "Global enterprises spend millions navigating fragmented regulations.",
      solution: "An AI-driven compliance OS that ingests regulatory changes and maps them to policy.",
      traction: ["$12K MRR in 3mo", "2 Fortune-500 pilots", "Integrated Stripe/Plaid/MT"],
      highlights: [
        { title: "Unified API", description: "Connects 50+ legacy systems" },
        { title: "AI Mapping", description: "98% automated reconciliation" },
        { title: "Real-time Auth", description: "Sub-second checks" },
      ],
      milestones: [
        { title: "Beta Launch", description: "500 waitlisted users onboarded", status: "achieved", achievedAt: new Date(), verifiedByInvestors: 2 },
        { title: "Reach ₹50L ARR", description: "Scale B2B pipeline", status: "in-progress" },
        { title: "Series A Lead", description: "Close tier-1 VC lead", status: "planned", targetDate: new Date(Date.now() + 90 * 86_400_000) },
      ],
    },
    {
      name: "QuantumLeap",
      tagline: "WebRTC mesh for global low-latency comms.",
      sector: "DeepTech",
      stage: "series-a",
      geography: "India",
      teamSize: 18,
      foundedYear: 2021,
      owner: founders[1]._id,
      founders: [founders[1]._id],
      askAmount: 400_000_000,
      valuationCap: 3_500_000_000,
      visibility: "public",
      verified: true,
      problem: "Real-time comms at scale is fundamentally broken.",
      solution: "Mesh routing protocol cuts latency 60% and media-server cost 8x.",
      traction: ["3.4M monthly concurrent peers", "4 enterprise contracts Q1 2026", "8.2k GitHub stars"],
      highlights: [
        { title: "Mesh Routing", description: "Self-healing peer topology" },
        { title: "Edge Decoding", description: "On-device codec offload" },
      ],
    },
    {
      name: "AuraPay",
      tagline: "UPI-native treasury for D2C.",
      sector: "FinTech",
      stage: "seed",
      geography: "India",
      teamSize: 6,
      foundedYear: 2024,
      owner: founders[0]._id,
      askAmount: 25_000_000,
      valuationCap: 150_000_000,
      visibility: "public",
      verified: true,
      problem: "D2C brands juggle 4-6 gateways and lose 1.8% to reconciliation drift.",
      solution: "Single ledger that unifies UPI/cards/wallets with auto-reconciliation.",
      traction: ["₹62Cr GMV last quarter", "38 D2C brands onboarded"],
      highlights: [{ title: "One Ledger", description: "UPI + cards + wallets" }],
    },
    {
      name: "Lumina",
      tagline: "Analytics for hardware fleets.",
      sector: "SaaS",
      stage: "seed",
      geography: "India",
      teamSize: 9,
      foundedYear: 2024,
      owner: founders[2]._id,
      askAmount: 12_000_000,
      valuationCap: 80_000_000,
      visibility: "public",
      problem: "Hardware companies fly blind once devices ship.",
      solution: "OTA telemetry + analytics tailored for fleet operators.",
      traction: ["12 paying customers", "₹40L ARR"],
      highlights: [],
    },
    {
      name: "NovaSpace",
      tagline: "Small-sat constellations as a service.",
      sector: "DeepTech",
      stage: "pre-seed",
      geography: "India",
      teamSize: 4,
      foundedYear: 2025,
      owner: founders[2]._id,
      askAmount: 100_000_000,
      visibility: "public",
      problem: "Custom small-sat fleets take 3+ years.",
      solution: "A reference platform + launch broker that compresses to 9 months.",
      traction: ["2 LoIs from Tier 1 telcos"],
      highlights: [],
    },
  ]);

  console.log(`Startups: ${startups.length}`);

  const posts = await Post.insertMany([
    {
      author: founders[1]._id,
      startup: startups[1]._id,
      content:
        "Just wrapped our Series A pitch deck. Working through WebRTC scalability for 10k+ concurrent peers — anyone done this at scale?",
      hashtags: ["webrtc", "seriesa"],
      reactionsCount: 24,
      interestedCount: 24,
      backedCount: 12,
      commentsCount: 12,
    },
    {
      author: investors[0]._id,
      content:
        "Writing $250K–$750K checks into pre-seed B2B AI infra in India. Technical founders shipping the impossible — reach out.",
      hashtags: ["preseed", "ai"],
      reactionsCount: 88,
      interestedCount: 88,
      commentsCount: 41,
    },
    {
      author: lawyers[0]._id,
      content:
        "Founders raising a SAFE this quarter — get your cap table double-checked before signing. Seeing too many post-money mistakes.",
      hashtags: ["legal", "safe"],
      reactionsCount: 14,
      interestedCount: 14,
      commentsCount: 22,
    },
    {
      author: founders[0]._id,
      startup: startups[0]._id,
      content:
        "NexusAI just integrated Modern Treasury. Compliance reconciliation that took ops days now happens in real-time.",
      hashtags: ["fintech", "launch"],
      reactionsCount: 9,
      interestedCount: 9,
      commentsCount: 3,
    },
    {
      author: cas[0]._id,
      content:
        "Reminder: Q1 advance tax is due by June 15 (corporates). Talk to your CA early — last-minute filings get expensive.",
      hashtags: ["finance", "tax"],
      reactionsCount: 6,
      interestedCount: 6,
      commentsCount: 2,
    },
  ]);

  console.log(`Posts: ${posts.length}`);
  console.log(`\nDemo accounts (password: ${PASSWORD}):`);
  for (const u of [...founders, ...investors, ...lawyers, ...cas]) {
    console.log(`  ${u.role.padEnd(8)} ${u.email}`);
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
