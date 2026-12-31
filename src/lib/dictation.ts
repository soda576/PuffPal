import fs from 'node:fs';
import path from 'node:path';
import { isMultiVisitorMode } from './db';

const dir = process.env.XINLIN_ASR_DIR;
const model = 'model.int8.onnx';

export function canDictateLocally(req: Request) {
  const host = req.headers.get('host') || '';
  return !!dir && !isMultiVisitorMode() && typeof process.getBuiltinModule === 'function'
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    && ['tokens.txt', model, 'node_modules/sherpa-onnx-node/package.json'].every(f => fs.existsSync(path.join(dir, f)));
}

type Stream = { acceptWaveform(wave: {sampleRate:number; samples:Float32Array}): void };
type Recognizer = { createStream():Stream; decodeAsync(s:Stream):Promise<{text:string}> };
let loading: Promise<Recognizer> | undefined;

async function loadRecognizer(root: string): Promise<Recognizer> {
  // The optional native module and its model live outside the deployed Next bundle.
  const localRequire = process.getBuiltinModule('module').createRequire(path.join(root, 'package.json'));
  const { OfflineRecognizer } = localRequire('sherpa-onnx-node');
  return OfflineRecognizer.createAsync({
    featConfig: { sampleRate:16000, featureDim:80 },
    modelConfig: { paraformer:{model:path.join(root, model)}, tokens:path.join(root,'tokens.txt'),
      numThreads:2, provider:'cpu', modelType:'paraformer' },
  });
}

export async function transcribe(samples: Float32Array) {
  loading ??= loadRecognizer(dir!).catch(err => { loading = undefined; throw err; });
  const recognizer = await loading;
  const stream = recognizer.createStream();
  stream.acceptWaveform({sampleRate:16000, samples});
  return (await recognizer.decodeAsync(stream)).text.trim();
}
