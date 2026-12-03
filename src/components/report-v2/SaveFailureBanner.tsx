import React from 'react';

export default function SaveFailureBanner() {
  return <div className="mx-auto mt-5 max-w-6xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status">Your session could not be fully saved. The run checkpoint is being retried automatically; this report may be incomplete.</div>;
}
