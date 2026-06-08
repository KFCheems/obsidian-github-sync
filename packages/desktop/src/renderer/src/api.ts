import type { ObsyncApi } from '../../shared/contract';

type WithEvents = ObsyncApi & {
  onSyncFinished: (cb: (data: unknown) => void) => () => void;
};

declare global {
  interface Window {
    obsync: WithEvents;
  }
}

export const api: WithEvents = window.obsync;
