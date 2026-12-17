export default function handler(
  _req: unknown,
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => { json: (body: unknown) => void };
  }
) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    multiplayer: false,
    platform: 'vercel',
    reason: 'Vercel serverless hosting does not run persistent Socket.IO WebSockets.',
  });
}
