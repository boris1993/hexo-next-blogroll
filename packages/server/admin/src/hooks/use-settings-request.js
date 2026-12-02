'use strict';

import { useEffect, useState } from 'react';

export function useSettingsRequest(load) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      data => { if (active) setResult({ data }); },
      error => { if (active) setResult({ error: { key: error.code } }); },
    );
    return () => { active = false; };
  }, [load, attempt]);

  return {
    ...result,
    retry() {
      setResult({});
      setAttempt(current => current + 1);
    },
  };
}
