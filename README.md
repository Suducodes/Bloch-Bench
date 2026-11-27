# Bloch Bench

An interactive Bloch sphere built as a precision instrument: a thin glass globe on an anodised base, a brass equator ring engraved in φ, and a brass meridian that turns with the state and is engraved in θ. The state is a machined needle you can grab.

The Figure button turns the instrument back into the textbook line drawing (and back again), because both are drawn from the same 3D geometry.

## Modes

| Mode | What you do | What it teaches |
|---|---|---|
| **Gates** | Press X, Y, Z, H, S, T (and daggers) or any Rₓ/R_y/R_z(α). Pin one result and compare it with another. | Every one-qubit gate is a rotation. A coral spindle shows the axis, and a wedge shows the angle. A phase dial shows the global phase the sphere cannot. |
| **Pulses** | Set the Rabi rate, drive phase, detuning, length and envelope. Add pulses and waits. Switch between the rotating and lab frames. | How gates are really made. Includes the Rabi curve, Ramsey fringes and detuned pulses. |
| **Noise** | Set T1 and T2, and show an ensemble of 400 spins with spread detunings. | Mixed states move inside the globe. Shows T2* dephasing and the spin echo refocusing it. |

**Measurement** works in every mode:
- one shot collapses the state and is added to the program;
- ×100 or ×1000 fresh copies fill a histogram against the Born rule;
- tomography draws its estimate as a teal ghost needle.

**Experiments** (each checks itself):
1. Reach |+i⟩ in two gates.
2. Show that H Z H = X.
3. Show that order matters.
4. Calibrate a π pulse.
5. Measure a hidden detuning.
6. Use a spin echo.
7. Identify a hidden state.

## Architecture

Every action becomes a **program**: a list of gate, drive, wait and measure segments. `compile()` turns it into a **trajectory**. The needle, trace, spindle, plots, readouts, narration and experiment checks all read `trajectory.at(t)`, so they cannot disagree. Scrubbing and replay come for free.

```
src/physics   qubit (SU(2), conventions) · bloch (exact exp of the 4×4 Bloch generator) · program · rng
src/engine    store (one store, one clock)
src/scene     stage · instrument · glass (Fresnel glass + fwidth graticule) · figure (textbook overlay) · textures (engraved dials)
src/ui        controls · readout · plots · measure · sequence · experiments · model
```

Conventions (also on the base plate and in the Model sheet):
- |ψ⟩ = cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩, with |0⟩ at the north pole;
- R_n(α) = exp(−iα n·σ/2) turns r by +α about n;
- δ = ω_drive − ω_qubit.

## Run

```
npm install
npm run dev            # http://localhost:5211
npm run test:physics   # 38 checks against textbook results
npm run build          # static site in dist/
```

Deep links: `#gates`, `#pulses`, `#noise`.
Deterministic scenes for screenshots: `?demo=hero|h|hzh|close|base|rabi|lab|detuned|ramsey|echo|echo-end|t2|measure|shot|tomo|tasks|model|figure`, captured headlessly with `tools/shot.ps1 -demo hero`.

Keys:
- Space: play or pause
- ← →: step between segments
- F: figure view
- 1 2 3: switch mode
- Esc: close the figure view or the Model sheet

**Teaching model.** It covers one qubit only. Ideal gates are instantaneous and are shown at a constant turning rate. Relaxation is Markovian at zero temperature.
