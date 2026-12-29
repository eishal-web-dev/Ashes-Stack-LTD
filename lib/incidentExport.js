import User from "../models/User.js";
import DocRecord from "../models/DocRecord.js";
import ActivityLog from "../models/ActivityLog.js";
import Ledger from "../models/Ledger.js";
import Task from "../models/Task.js";
import Review from "../models/Review.js";
import SecurityEvent from "../models/SecurityEvent.js";

// A read-only, bounded export. No file contents, credentials, hashes, or tokens.
export async function incidentExport(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const start = new Date("2026-12-29T07:00:00Z");
  const end = new Date("2026-12-29T09:00:00Z");
  const range = { $gte: start, $lte: end };
  const filter = { $or: [{ createdAt: range }, { updatedAt: range }] };
  const MAX = 1000;
  const sections = [
    ["accounts", User, filter, "name email role createdAt updatedAt disabledAt"],
    ["documents", DocRecord, filter, "client title type status sentBy createdAt updatedAt signedAt paymentStatus"],
    ["activity", ActivityLog, { createdAt: range }, "client action actor meta createdAt updatedAt"],
    ["ledger", Ledger, filter, "category createdBy createdAt updatedAt paid"],
    ["tasks", Task, filter, "assignedTo assignedBy relatedClient title status createdAt updatedAt"],
    ["reviews", Review, filter, "client rating createdAt updatedAt"],
    ["securitySinceIncident", SecurityEvent, { createdAt: { $gte: start } }, "event actor path method ip requestId userAgent targetId result createdAt"],
  ];
  const data = Object.fromEntries(await Promise.all(sections.map(async ([name, model, query, select]) => {
    const [count, rows] = await Promise.all([model.countDocuments(query), model.find(query).select(select).sort({createdAt: 1}).limit(MAX).lean()]);
    return [name, { count, truncated: count > MAX, rows }];
  })));
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", 'attachment; filename="Ashes_Incident_AS-2026-1229_DB_review.json"');
  return res.status(200).json({ incident: "AS-2026-1229", generatedAt: new Date().toISOString(), windowUTC: {start, end}, limitation: "Current records, not historical snapshots. If a record was deleted or subsequently modified it may not be represented. New security records do not reconstruct historical requests.", ...data });
}
