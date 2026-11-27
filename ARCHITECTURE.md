# Bloch Sphere: architecture and design plan

Status: built 2026-11-27. The opening sequence (section 1) was dropped at the user's request; the figure morph lives on the Figure button.

## 1. The idea

**The Bloch sphere is built as a precision instrument that sits on a bench.**

The default result for this topic is a glowing wireframe ball with a neon arrow on a starfield. We avoid it by making a thing that looks machined:

| Part | What it is on screen | What it teaches |
|---|---|---|
| Globe | Thin glass with a fine etched graticule | The surface holds the pure states |
| Equator ring | Brass, with φ engraved from 0° to 360° | φ is read off a real scale |
| Meridian arc | Brass, with θ from 0° to 180°; turns to follow the state | θ is read off a real scale |
| State needle | Machined rod from a centre pivot, bead at the tip | The state \|ψ⟩. It can be grabbed and dragged |
| Poles | Two engraved caps, \|0⟩ and \|1⟩ | Orthogonal states sit opposite each other |
| Drop line and shadow | Dotted lines to the equator plane, as in the textbook figure | The x, y and z components |
| Rotation spindle | A rod that swings into place along a gate's axis | **Every one-qubit gate is a rotation** |
| Trace | A thin inlaid arc left by the tip, with a wedge showing angle α | The path matters, not only the end point |
| Base | Heavy anodised base with an engraved plate: conventions and model name | A place and a scale, like the Pico bench mat |

### The opening moment
The app opens on the textbook figure (the reference image): black line art on paper, same viewpoint, same labels. The camera then starts to move. The flat lines turn out to be the edges of a real object: the dashed ellipse becomes the brass equator, the arrow becomes the needle, and the bench appears around it. It takes about 5 seconds, can be skipped, and runs backwards from a **Figure** button.

This links what students have seen in class to what they are about to use. It is also the one expensive effect. Everything else stays restrained.

## 2. What the user can do

Three modes. Measurement is a tool inside all three.

### Gates (geometry)
- Drag the needle, or type θ and φ.
- Apply X, Y, Z, H, S, T, S†, T†, Rx(α), Ry(α), Rz(α), or a custom axis.
- Build a sequence on a strip, then scrub it back and forth.
- Compare two sequences with ghost needles (H Z H against X; order of two rotations).
- **Phase dial:** shows the global phase that the sphere cannot show. A 2π turn brings the needle home while the dial reads −1.

### Pulses (how gates are really made)
- Drive controls: Rabi rate Ω, drive phase χ, detuning δ, duration, square or Gaussian envelope.
- Rotating frame and lab frame toggle. The lab frame draws the spiral, with the slow-down factor printed on screen.
- Presets: Rabi, Ramsey, spin echo.

### Noise (why real qubits fail)
- T1 and T2 controls. The needle shortens and moves **inside** the globe: a mixed state.
- Ensemble view: about 500 faint vectors with spread detunings fan out, then refocus after an echo pulse. This links to the spin echo in the MRI twin.
- Purity and coherence readouts.

### Measure (tool)
- Pick an axis. One shot collapses the needle to ±n.
- 1000 shots fill a histogram that approaches P = (1 ± r·n)/2.
- Tomography: measure x, y and z on many fresh copies and watch the estimate close in on the true vector.

### Experiments (they check themselves)
1. Reach \|+i⟩ from \|0⟩ with two gates.
2. Show that H Z H = X.
3. Show that two rotations in swapped order give different states.
4. Find the π-pulse length from a Rabi curve.
5. Find an unknown detuning from Ramsey fringes.
6. Get the signal back with a spin echo.
7. Identify a hidden state from shot counts.

## 3. Physics core

Plain TypeScript with no DOM or three.js imports. It is tested on its own.

### Fixed conventions (printed on the base plate and in the Model sheet)
- \|ψ⟩ = cos(θ/2)\|0⟩ + e^{iφ} sin(θ/2)\|1⟩
- r = (sin θ cos φ, sin θ sin φ, cos θ). \|0⟩ is the north pole and the ground state.
- R_n(α) = exp(−i α n·σ/2) turns r by +α about n (right-hand rule).
- Rotating frame: H/ħ = ½ [Ω cos χ σx + Ω sin χ σy + δ σz], with **δ = ω_drive − ω_qubit**.
- Bench frame: H/ħ = −½ ω_q σz, so in the lab frame φ **decreases** at ω_q.
- Physics is z-up and three.js is y-up. One function converts between them. Nothing else does.

Sign errors are the most likely physics bug here, so each convention above gets a test.

### Equations
- Ω_vec = (Ω cos χ, Ω sin χ, δ)
- dx/dt = (Ω_vec × r)_x − x/T2
- dy/dt = (Ω_vec × r)_y − y/T2
- dz/dt = (Ω_vec × r)_z − (z − 1)/T1
- The UI enforces T2 ≤ 2·T1, with 1/T2 = 1/(2·T1) + 1/Tφ.

### Solvers
- **No noise:** exact Rodrigues rotation, plus the SU(2) matrix so global phase is tracked.
- **With noise:** for each constant segment, the exact exponential of the 4×4 affine matrix (scaling and squaring).
- **Shaped pulses:** cut into short constant slices.
- **Ensemble (T2*):** fixed Gaussian detuning samples, propagated on the CPU. 500 vectors is cheap enough that no GPU compute is needed.
- **Measurement:** seeded random numbers, so a replay gives the same shots.

No frame-by-frame numerical integration, so frame rate can never change a result.

### Default numbers (a typical superconducting qubit, for teaching)
ω_q/2π = 5 GHz, Ω/2π = 25 MHz (π pulse = 20 ns), T1 = 100 µs, T2 = 80 µs. A "short-lived qubit" preset makes decay visible within a few pulses. The time scale is always on screen (for example "1 s on screen = 20 ns").

## 4. Key decision: one program, one clock

Everything the user does produces a **program**: a list of segments.

```
Segment = gate(axis, angle) | drive(Ω, χ, δ, duration, shape) | idle(duration) | measure(axis)
```

`compile(program, noise, seed)` returns a **trajectory**. `trajectory.at(t)` returns r, the density matrix, the global phase (coherent runs only) and the active segment.

The needle, trace, spindle, plots, readouts, narration, experiment checks and sound all read `at(t)` and nothing else. This gives:
- scrubbing and reverse playback with no extra code;
- plots that cannot disagree with the 3D view;
- shareable links (`#gates?p=H,T,H`);
- repeatable screenshots and tests.

Dragging the needle sets the program's starting state.

```
UI input ─▶ store (program, noise, seed, view) ─▶ compile ─▶ trajectory
                                                              │ at(clock.t)
                            ┌───────────┬───────────┬─────────┴──┬─────────┐
                          scene       plots      readouts    narration   checks
```

## 5. Code layout and stack

The stack matches Tunnel Lab: Vite, TypeScript, three 0.170, no UI framework, fonts bundled with fontsource, GitHub Pages through Actions. WebGL2 only, because the target is Intel UHD graphics.

```
bloch-sphere/
  src/
    physics/   complex  su2  bloch  propagate  program  trajectory  ensemble  measure
    engine/    store  clock  links
    scene/     stage  instrument  globe  needle  trace  spindle  ensemble  figure  camera  labels
    ui/        panel  toolbar  sequence  plots  readouts  kets  narrate  experiments  app.css
  assets-src/  blender/*.py   (re-runnable scripts for the instrument body)
  public/assets/instrument.glb
  tools/       check-physics.ts  shot.ps1
```

**Model split:**
- **Blender:** base, yoke, pivot, needle and screws. These need real bevels, knurling and baked ambient occlusion. All steps are scripted from the start (the MRI twin's core layers were built by hand and still are not scripted).
- **Code:** rings, scales, graticule, trace and wedge. Their angles must be mathematically exact.

**Reuse:** copy `stage`, `materials`, `textures`, the plot base, panel CSS and `shot.ps1` from Tunnel Lab and trim them. Do not build a shared framework yet. Extract one after the second new simulation, when we know what really repeats.

## 6. Look

The family look comes from the Pico bench and Tunnel Lab. The material quality and opening come from the MRI twin.

### What makes those two work (checked on screen)
- One physical object is the subject and fills the screen. Panels float around it.
- It sits in a place: the cutting mat with its ruler, or the scanner room and studio hall.
- Titles and labels carry real facts and units ("51 × 21 × 1 mm", "superconducting, 1.5 T").
- The camera is authored.
- The MRI home screen uses one plain sentence over a real scene, with very little interface.

### Tokens
- Colours: bench `#0d1216`, text `#ebe7dc`, muted `#9aa4ad`, gold `#e2b457`, teal `#5fd0c3`.
- Fonts: Saira Semi Condensed for titles, IBM Plex Sans for text, IBM Plex Mono for numbers and codes.
- Each colour has **one meaning:** ivory and gold = the state; teal = measurement and probability; a muted coral = the drive and rotation axis. The three axes are told apart by engraved letters, not by red, green and blue.
- Layout: title top-left, mode switch top-centre, controls left, instruments right, toolbar bottom (as in Tunnel Lab). The Figure view and presentation view hide all panels.

### Rendering
- Soft-box environment light, one shadow-casting key light, a contact shadow under the base.
- Globe: a custom thin-glass shader (Fresnel edge and environment reflection, back faces drawn first). Three.js `transmission` is not used: it costs a lot and tends to look cloudy.
- Graticule: drawn in the shader with `fwidth` antialiasing, so lines stay 1 px sharp. Far-side lines are dimmer and dashed, as in a technical drawing.
- Engraved scales: high-resolution canvas textures or SDF text, checked at close zoom.
- Metals: brushed brass and bead-blasted aluminium, with roughness detail.
- **No bloom, no clearcoat sheen.** Tunnel Lab v1 was rejected for glare.

### Motion
- **Physics is never eased.** A constant drive turns the needle at a constant rate. A Gaussian pulse speeds up and slows down because Ω(t) does.
- Ideal gates have no real duration, so they play as constant-rate rotations.
- Easing is for the camera and interface only.
- With reduced motion turned on, camera moves cut and the opening is skipped.

## 7. Rules against the vibecoded look

Each rule can be checked on a screenshot or in the code.

1. No purple-to-blue gradients, gradient text, neon glow, starfield or decorative particles.
2. Every moving mark stands for a computed value. If it carries no data, remove it.
3. Every number has a unit or is clearly dimensionless, with a sensible number of digits.
4. No grid of rounded feature cards, emoji icons, hero badge or "Explore the quantum world" copy. Icons are one hand-drawn set at one stroke weight.
5. Narration states what is happening **now**, with the live numbers: "Turning 180° about (x+z)/√2. |0⟩ is moving to |+⟩."
6. Math is typeset properly: stacked fractions, correct ψ and ⟩, upright operators. **Early check:** confirm the bundled fonts contain ⟩, ψ, †, θ and φ. If not, draw kets with KaTeX or SVG.
7. Labels never overlap or clip, at 1920×1080, 1366×768 and projector zoom. Leader lines keep them off the globe.
8. At most one accent per meaning, and at most two panel styles.
9. Empty space is allowed. A new control must serve an experiment or a lesson.
10. State the limits honestly: one qubit only; two entangled qubits cannot be drawn as two such spheres; for a superconducting qubit these axes are **not** directions in the room (for a spin-½ they are).

## 8. Quality gates

### Physics tests (`npm run test:physics`)
- Each gate matches its 2×2 matrix up to the expected global phase.
- H Z H = X, S² = Z, T² = S.
- R_n(2π) = −1 on the state, and r is unchanged.
- r computed from the amplitudes equals r from the rotation, for random states and gates.
- Rabi: P1 = Ω²/(Ω²+δ²) · sin²(√(Ω²+δ²) t/2).
- Ramsey fringe frequency = |δ|. The sign of the φ drift matches the convention.
- Free decay: x and y fall as e^(−t/T2); z = 1 + (z0 − 1) e^(−t/T1).
- |r| ≤ 1 always.
- The ensemble envelope matches e^(−σ²t²/2) · e^(−t/T2) within sampling error. An ideal echo with no T2 decay recovers fully.
- 10⁵ seeded shots give P within 4 standard errors.

### Visual and speed
- Deterministic `advance(seconds)` hook and headless screenshots of fixed deep links.
- 60 fps at 1920×1080 on Intel UHD. Pixel ratio adapts before effects are removed.
- Render only when something changes.
- First view under 3 MB.

## 9. Phases

Each phase ends with something to look at. The look is approved **before** features are built.

| Phase | Work | Done when |
|---|---|---|
| 0. Look | Instrument, globe shader, lights, bench, title block. Static | Sudarshan approves stills of the hero, a scale close-up and the Figure view |
| 1. Core | Physics, program and trajectory, tests | All physics tests pass |
| 2. Gates | Drag, gates, spindle, trace, sequence strip, phase dial, readouts | H Z H = X can be shown from start to finish |
| 3. Pulses | Drive controls, both frames, Rabi and Ramsey plots | Plots and needle agree under scrubbing |
| 4. Noise and measure | T1/T2, ensemble, echo, shots, tomography | The echo refocusing is clear without explanation |
| 5. Teach and ship | Opening sequence, experiments, narration, Model sheet, performance, Pages | Speed targets met; Sudarshan approves publishing |

If time is short, ship after phase 2 with the opening sequence. It is a complete lesson on its own.

## 10. Risks

| Risk | Plan |
|---|---|
| The glass looks flat or cluttered with lines behind it | Settle this in phase 0. Fallback: a frosted back half and a clear front |
| Needle or labels get lost behind rings | Rings fade where they cross the needle; the camera suggests a clear angle |
| The opening morph does not line up | Draw the Figure view from the same 3D geometry with an orthographic oblique camera, so the line-up is built in. The textbook figure's projection is not a true perspective, so match it with a shear matrix |
| Too many controls | Three modes, each showing only its own controls |

## 11. Assumptions (change these if wrong)
- A standalone project and site, not a fourth tab in Tunnel Lab.
- For teaching, one qubit only. More simulations will follow in the same family look.
- Desktop and projector first. Phones get orbit and gates.
- No deadline known.
- Nothing is pushed or published without asking. GitHub identity is Suducodes only.
