// Loaded with a dynamic import so the ~1 MB library and the CLIP model download only when tagging is asked for.
import { pipeline, type ProgressInfo, type ZeroShotImageClassificationPipeline } from '@huggingface/transformers';
import { ROOM_KEYS, ROOMS, type Room } from './shots';

const MODEL = 'Xenova/clip-vit-base-patch32';
let classifier: Promise<ZeroShotImageClassificationPipeline> | null = null;

export function loadTagger(onProgress: (fraction: number) => void) {
  classifier ??= (pipeline('zero-shot-image-classification', MODEL, {
    dtype: 'q8',
    progress_callback: (p: ProgressInfo) => {
      if (p.status === 'progress_total') onProgress(p.progress / 100);
    },
  }) as Promise<ZeroShotImageClassificationPipeline>).catch((e) => {
    classifier = null; // allow a retry after a network failure
    throw e;
  });
  return classifier;
}

const labels: string[] = ROOM_KEYS.map((k) => ROOMS[k].prompt);

/** Best room for one image URL (blob: or http:), with its confidence 0..1. */
export async function tagImage(url: string): Promise<{ room: Room; score: number }> {
  const clf = await classifier!;
  const out = (await clf(url, labels, { hypothesis_template: 'a real estate photo of {}' })) as { label: string; score: number }[];
  const best = out[0];
  return { room: ROOM_KEYS[labels.indexOf(best.label)], score: best.score };
}
