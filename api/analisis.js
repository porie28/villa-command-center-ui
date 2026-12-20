export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  // Cek Kode Akses Owner
  const expectedCode = process.env.OWNER_ACCESS_CODE || "";
  const sentCode = req.headers["x-owner-code"] || "";
  if (!expectedCode || sentCode !== expectedCode) {
    return res.status(401).json({ error: "Kode akses Owner salah atau belum diisi." });
  }

  try {
    const { text, session_id, files } = req.body || {};
    if (!Array.isArray(files) || !files.length) {
      return res.status(400).json({ error: "Tidak ada file yang dikirim" });
    }

    const sbUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    const sbServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    const cc6Url = process.env.N8N_CC6_URL || "";
    const n8nKey = process.env.N8N_API_KEY || "";

    if (!sbUrl || !sbServiceKey || !cc6Url) {
      return res.status(500).json({ error: "Environment variables Vercel belum lengkap" });
    }

    // Buat Signed Read URL sementara (berlaku 1 jam) agar n8n bisa mengunduh file
    const signedFiles = [];
    for (const f of files) {
      const sr = await fetch(`${sbUrl}/storage/v1/object/sign/cc-lampiran/${encodeURIComponent(f.path)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sbServiceKey}`,
          apikey: sbServiceKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ expiresIn: 3600 })
      });

      if (!sr.ok) {
        const txt = await sr.text();
        return res.status(sr.status).json({ error: "Gagal membuat tautan baca sementara: " + txt });
      }

      const sData = await sr.json();
      const signedUrl = sData.signedURL?.startsWith("http")
        ? sData.signedURL
        : `${sbUrl}/storage/v1${sData.signedURL}`;

      signedFiles.push({
        url: signedUrl,
        nama: f.nama,
        mime: f.mime,
        ukuran: f.ukuran,
        path: f.path
      });
    }

    // Kirim ke Webhook CC6 di n8n
    const n8nRes = await fetch(cc6Url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(n8nKey ? { "X-API-Key": n8nKey } : {})
      },
      body: JSON.stringify({
        text: text || "Analisis lampiran ini.",
        session_id: session_id || "s-" + Date.now(),
        files: signedFiles
      })
    });

    const out = await n8nRes.json().catch(() => ({}));
    return res.status(n8nRes.status).json(out);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
