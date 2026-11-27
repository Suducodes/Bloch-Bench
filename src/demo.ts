// Deterministic scenes for screenshots and checks: ?demo=<name>. Frames are stepped by hand, so a
// headless browser always captures the same picture.
import * as THREE from 'three';
import type { App } from './app';
import { CENTER } from './scene/frame';

export function runDemo(app: App, name: string) {
  const { stage, st } = app;
  stage.manual = true;
  const shot = () => { stage.advance(0.05); app.frozen = true; stage.manual = false; stage.wake(3); document.title = `${document.title} [ready]`; };
  const skip = () => { app.skip(); stage.advance(0.2); };
  switch (name) {
    case 'figure': app.toggleFigure(); stage.advance(2); break;
    case 'hero': skip(); stage.advance(1.5); break;
    case 'h': skip(); st.setStart([0, 0, 1]); st.gate('H'); stage.advance(0.8); break;
    case 'hzh': skip(); st.setStart([0, 0, 1]); st.gate('H'); st.gate('Z'); st.gate('H'); stage.advance(2.0); break;
    case 'close': {
      skip();
      stage.jump({ pos: CENTER.clone().add(new THREE.Vector3(1.05, 0.55, 2.0)), target: CENTER.clone().add(new THREE.Vector3(0.35, -0.05, 0.6)) });
      stage.advance(0.5); break;
    }
    case 'base': {
      skip();
      stage.jump({ pos: new THREE.Vector3(0.9, 0.62, 2.35), target: new THREE.Vector3(0.25, 0.18, 0.4) });
      stage.advance(0.5); break;
    }
    case 'rabi': skip(); app.setMode('pulses'); app.ctl.pulsePreset('rabi'); stage.advance(4.2); break;
    case 'lab': skip(); app.setMode('pulses'); st.ui((s) => { s.frame = 'lab'; }); app.ctl.pulsePreset('pi'); stage.advance(5.0); break;
    case 'detuned': skip(); app.setMode('pulses'); app.ctl.pulsePreset('detuned'); stage.advance(6.5); break;
    case 'ramsey': skip(); app.setMode('pulses'); app.ctl.pulsePreset('ramsey'); stage.advance(6); break;
    case 'echo': skip(); app.setMode('noise'); app.ctl.noisePreset('echo'); stage.advance(4.6); break;
    case 'echo-end': skip(); app.setMode('noise'); app.ctl.noisePreset('echo'); stage.advance(30); break;
    case 't2': skip(); app.setMode('noise'); app.ctl.noisePreset('t2'); stage.advance(6); break;
    case 'measure': skip(); st.setStart([Math.sin(1.1), 0, Math.cos(1.1)]); app.meas.copies(1000); stage.advance(0.4); break;
    case 'shot': skip(); st.setStart([Math.sin(1.1), 0, Math.cos(1.1)]); app.meas.shot(); stage.advance(0.62); break;
    case 'tomo': skip(); st.setStart([0.5, 0.6, 0.62]); app.meas.tomography(); stage.advance(0.4); break;
    case 'tasks': skip(); document.getElementById('btn-tasks')!.click(); app.exps.activate('hzh'); stage.advance(0.8); break;
    case 'model': skip(); document.getElementById('btn-model')!.click(); stage.advance(0.5); break;
    default: skip();
  }
  shot();
}
