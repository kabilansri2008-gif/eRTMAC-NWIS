"use client";

import dynamicImport from "next/dynamic";

const AppRoot = dynamicImport(() => import("@/components/app-root"), {
  ssr: false,
  loading: () => <Splash />,
});

function Splash() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 grid-bg">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-cyan-400 to-sky-600 flex items-center justify-center shadow-lg shadow-cyan-500/30">
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-background" fill="currentColor" aria-hidden>
            <path d="M12 2L4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4zm0 4.2c1.7 1.1 3 2.1 3 3.8s-1.3 3.4-3 4.5c-1.7-1.1-3-2.8-3-4.5s1.3-2.7 3-3.8z" />
          </svg>
        </div>
        <div>
          <p className="font-semibold tracking-tight">eRTMAC-NWIS</p>
          <p className="text-[10px] text-muted-foreground tracking-[0.18em] uppercase">Nearby Wells Intelligence System</p>
        </div>
      </div>
      <div className="w-40 h-1 rounded-full overflow-hidden bg-muted">
        <div className="h-full w-1/2 bg-cyan-400 shimmer rounded-full" />
      </div>
    </div>
  );
}

export default function Page() {
  return <AppRoot />;
}
