// Farm and crop names written in English letters are shown in Marathi letters to Marathi users
import { useEffect } from 'react';
import { useFarms, useCrops } from '../hooks';
import { setAutoNames } from '../i18n';

export default function AutoNames() {
  const farms = useFarms();
  const crops = useCrops();
  const key = [...(farms || []).map((f) => f.name), ...(crops || []).map((c) => `${c.cropName}|${c.farmName}`)].join(',');
  useEffect(() => {
    const names = [...(farms || []).map((f) => f.name), ...(crops || []).flatMap((c) => [c.farmName])].filter(Boolean);
    setAutoNames(names);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
