export default function HomePage() {
  return (
    <main>
      <h1>Ledgerline</h1>
      <p>Invoicing for small teams. Each workspace sees its own invoices and can export them as JSON.</p>
      <ul>
        <li>
          <code>GET /api/invoices/:id</code> reads one invoice.
        </li>
        <li>
          <code>DELETE /api/invoices/:id</code> removes one invoice.
        </li>
        <li>
          <code>POST /api/workspace/export</code> exports a workspace.
        </li>
      </ul>
    </main>
  );
}
