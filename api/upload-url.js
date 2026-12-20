export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  // Cek Kode Akses Owner
  const expectedCode = process.env.OWNER_ACCESS_CODE || "";
  const sentCode = req.headers["x-owner-code"] || "";
  if (!expectedCode || sentCode !== expectedCode) {
    return res.status(401).json({ error: "Kode akses Owner salah atau belum diisi." });
  }

  try {
    const { nama, mime, ukuran } = req.body || {};
    if (!nama) return res.status(400).json({ error: "Nama file wajib diisi" });
    if (ukuran > 10 * 1024 * 1024) return res.status(400).json({ error: "Ukuran file maksimal 10 MB" });

    const sbUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    const sbServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!sbUrl || !sbServiceKey) {
      return res.status(500).json({ error: "SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di Vercel" });
    }

    const safeName = String(nama).replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${Date.now()}_${safeName}`;

    // Minta Signed Upload URL ke Supabase Storage (bucket privat: cc-lampiran)
    const r = await fetch(`${sbUrl}/storage/v1/object/upload/sign/cc-lampiran/${encodeURIComponent(path)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sbServiceKey}`,
        apikey: sbServiceKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ upsert: true })
    });

    if (!r.ok) {
      const txt = await r.text();
      return res.status(r.status).json({ error: "Gagal membuat upload URL Supabase: " + txt });
    }

    const data = await r.json();
    const uploadUrl = data.url?.startsWith("http")
      ? data.url
      : `${sbUrl}/storage/v1${data.url}`;

    return res.status(200).json({ uploadUrl, path, mime });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
