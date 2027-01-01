import type { GameHeartbeat } from '../../../shared/cloud';
import type { HeartbeatReply } from '../../../shared/releases';

// A single report is outstanding per process. Game traffic and RTC never use IPC.
export function childChannel(generation: string) {
  let serial = 0, retiring = false;
  let callback: ((reply?: HeartbeatReply) => void) | undefined;
  process.on('message', (msg: { serial?: number; reply?: HeartbeatReply; retiring?: boolean }) => {
    if (typeof msg.retiring === 'boolean') retiring = msg.retiring;
    if (msg.serial === serial) callback?.(msg.reply);
  });
  return {
    generation,
    draining: () => retiring,
    report: (beat: GameHeartbeat) => new Promise<HeartbeatReply>((resolve, reject) => {
      const timer = setTimeout(() => callback?.(), 20000);
      callback = reply => {
        clearTimeout(timer);
        callback = undefined;
        if (reply) resolve(reply);
        else reject(Error('No manager acknowledgement'));
      };
      process.send!({ serial: ++serial, beat });
    }),
  };
}
