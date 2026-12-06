import React from 'react';

export default function SaveFailureBanner() {
  return <div className="mx-auto mt-5 max-w-6xl rounded-xl border border-spot-300 bg-spot-50 px-4 py-3 text-sm text-spot-950 dark:border-spot-900 dark:bg-spot-950/40 dark:text-spot-100" role="status">Your session could not be fully saved. The run checkpoint is being retried automatically; this report may be incomplete.</div>;
}
