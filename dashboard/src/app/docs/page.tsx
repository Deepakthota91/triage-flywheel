export default function DocsPage() {
  return (
    <div>
      <div className="card">
        <h2>API Quickstart (v1)</h2>
        <p style={{ color: "#94a3b8" }}>
          Authenticate server-to-server requests with your tenant key in the{" "}
          <code>X-API-Key</code> header.
        </p>
        <pre style={{ background: "#0f172a", padding: 14, borderRadius: 8, overflowX: "auto" }}>
{`curl -X POST http://localhost:8000/v1/tickets \\
  -H "X-API-Key: tf_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"customer_ref":"cust_42","subject":"Cannot pay bill","body":"Portal returns 500"}'`}
        </pre>
      </div>

      <div className="card">
        <h3>Webhook Signature Verification (HMAC-SHA256)</h3>
        <p style={{ color: "#94a3b8", fontSize: 14 }}>
          Every webhook includes <code>X-TF-Signature: t=&lt;unix&gt;,v1=&lt;hmac_sha256&gt;</code>.
          Reject payloads older than 300 seconds to prevent replay attacks.
        </p>
        <pre style={{ background: "#0f172a", padding: 14, borderRadius: 8, overflowX: "auto" }}>
{`import hmac, hashlib, time
parts = dict(p.split("=", 1) for p in header.split(","))
assert abs(time.time() - int(parts["t"])) <= 300
expected = hmac.new(secret.encode(), f"{parts['t']}.".encode() + body, hashlib.sha256).hexdigest()
assert hmac.compare_digest(parts["v1"], expected)`}
        </pre>
      </div>
    </div>
  );
}
