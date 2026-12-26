import "dotenv/config";
import mongoose from "mongoose";
import { TestAttempt } from "../models/TestAttempt.js";

// Explicit, additive rollout only. Never sync/drop other indexes.
const apply = process.argv.includes("--apply");
const uri = process.env.MONGO_URI;
if (!uri) throw new Error("MONGO_URI is required");
const index = { userId: 1, status: 1, startedAt: -1 };
try {
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  const collection = TestAttempt.collection;
  const status = { $in: ["submitted", "timeout", "expired"] };
  const sample = await collection.findOne({ status }, { projection: { userId: 1 } });
  const filter = { userId: sample?.userId ?? new mongoose.Types.ObjectId(), status };
  async function report(label) {
    const plan = await collection.find(filter).sort({ startedAt: -1 }).limit(40).explain("executionStats");
    const { nReturned, totalDocsExamined, totalKeysExamined } = plan.executionStats;
    const stages = new Set();
    JSON.stringify(plan.queryPlanner.winningPlan, (key, value) => {
      if (key === "stage") stages.add(value);
      return value;
    });
    console.log(label, JSON.stringify({ stages: [...stages], nReturned, totalDocsExamined, totalKeysExamined }));
  }
  await report("Current");
  if (apply) {
    await collection.createIndex(index);
    await report("After createIndex");
  }
} finally {
  await mongoose.disconnect();
}
