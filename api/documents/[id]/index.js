import { dbConnect } from "../../../lib/mongodb.js";
import DocRecord from "../../../models/DocRecord.js";
import { getUserFromReq, portalIncidentLockdown } from "../../../lib/auth.js";
import { logActivity } from "../../../lib/logActivity.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const authUser = await getUserFromReq(req);
  if (!authUser || authUser.role !== "admin") return res.status(403).json({ error: "Admin only" });
  await dbConnect();

  if (req.method === "DELETE") {
    if (portalIncidentLockdown()) return res.status(423).json({ error: "Deletion paused to preserve incident evidence." });
    const doc = await DocRecord.findByIdAndDelete(req.query.id);
    if (!doc) return res.status(404).json({ error: "Document not found" });
    await logActivity(doc.client, "document_deleted", { type: doc.type, title: doc.title }, authUser.id);
    return res.status(200).json({ ok: true, id: doc._id });
  }

  res.status(405).json({ error: "Method not allowed" });
}
