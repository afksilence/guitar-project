import { useEffect, useState } from 'react';
import { subscribeSamplerStatus, type SampleSetName, type SamplerStatus } from './engine';

export function useSamplerStatus() {
  const [state, setState] = useState<{ status: SamplerStatus; set: SampleSetName }>({
    status: 'loading',
    set: 'steel',
  });

  useEffect(() => subscribeSamplerStatus((status, set) => setState({ status, set })), []);

  return state;
}
