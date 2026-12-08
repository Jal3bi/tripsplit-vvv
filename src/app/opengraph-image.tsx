import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'tripsplit — Plan multi-stop trips. Settle cleanly.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#FAF9F6',
          padding: '64px 72px',
          color: '#1A2340',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50% 50% 50% 4px',
                backgroundColor: '#FF5A5F',
                transform: 'rotate(-45deg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            />
            <span
              style={{
                fontSize: '34px',
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: '#1A2340',
              }}
            >
              tripsplit
            </span>
          </div>
          <span
            style={{
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#FF5A5F',
            }}
          >
            Group Travel · Expense Ledger
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '72px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <span>Plan multi-stop trips.</span>
            <span style={{ color: '#FF5A5F' }}>Settle cleanly.</span>
          </div>
          <div
            style={{
              fontSize: '28px',
              color: '#475569',
              maxWidth: '900px',
              lineHeight: 1.4,
            }}
          >
            Mid-route itinerary editing, late-joiner &amp; stop-skip splits, deterministic cent
            math, and near-minimal UPI payouts.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: '2px solid #E2E8F0',
            paddingTop: '24px',
            fontSize: '22px',
            color: '#64748B',
            fontWeight: 600,
          }}
        >
          <span>Exact · Equal · % · Shares</span>
          <span>Live Collaboration · Offline PWA Cache</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
