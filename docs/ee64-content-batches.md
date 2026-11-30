# Circuits and devices content batches

Skill graph for the course box `ee64`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Circuits and devices. The selector label is `Introduction to Circuits and Devices (Berkeley EE 64)`. The catalog description names time and frequency, complex arithmetic, phasors, Kirchhoff's laws, elements and devices, RLC circuits, op-amp signal processors, feedback, and circuit models beyond the electronic case. Topic order for the lectures follows the Spring 2024 lecture list of the course this number replaces: first-order resistor-capacitor and resistor-inductor circuits, a transistor as a switch with converters, second-order RLC circuits, impedance and complex exponentials, transfer functions and Bode plots, state-space models, system identification, feedback, controllability, and linearization. The orthogonalization, spectral theorem, singular value decomposition, and principal-component meetings on that 2024 list are the Spring 2026 list of EE 66, so they are not placed here again. The catalog names op-amp signal processors, which that lecture list does not itemize, so those skills sit between the frequency block and the state model.
- **After:** 41 skills in the box. 9 are new. 32 are skills already in the tree, placed here because this course teaches them.
- **Schedule check:** the circuit and feedback meetings are about fifteen lectures, and almost every one is a skill already in the tree: Ohm's law, the two Kirchhoff rules, the first-order transient, the inductor-capacitor oscillation, phasors, the transfer function, Bode plots, the state model, discrete time, system identification, feedback, reachability, and linearization. The new skills are the switch and the converters, which the device course teaches only as full current equations, and the ideal op-amp constraints with the resistor circuits that use them. That is 41 skills in the box. The count is under 50 because reuse covers the lectures the schedule shares with the device course, the electricity course, and the feedback course.

## Topic boxes

| box | title | skills |
|---|---|---|
| `ee64/transients` | Kirchhoff's laws and first-order circuits | `ohms-law`, `kirchhoff-junction`, `kirchhoff-loop`, `capacitance`, `rc-transient`, `inductance`, `rl-transient`, `first-order-sys` |
| `ee64/devices` | Switches and converters | `mos-switch`, `cmos-inverter`, `rc-switch-model`, `resistor-dac`, `adc-thresholds` |
| `ee64/rlc` | Second-order circuits and impedance | `lc-oscillations`, `second-order-sys`, `rlc`, `cx-exp`, `sinusoid-resp`, `phasors`, `direct-h` |
| `ee64/bode` | Transfer functions and Bode plots | `tf`, `freq-resp-circuits`, `pole-zero`, `bode`, `bode-circuits` |
| `ee64/opamps` | Op-amp signal processors | `ideal-opamp-constraints`, `inverting`, `noninverting-closed-loop-gain`, `summing-opamp`, `integrator-opamp` |
| `ee64/dynamics` | State-space circuit models | `state-space-model`, `ss-solution`, `eig-modes`, `discrete-time`, `sys-id` |
| `ee64/feedback` | Feedback and controllability | `fb-intro`, `loop-gain`, `fb-concepts`, `stability`, `reachability`, `linearization` |

`cx-exp` is also in EE 66. Both lecture lists teach the complex exponential.

## Reused skills

The first-order box reuses the electricity-course laws and transients, plus `first-order-sys`. The frequency boxes reuse `lc-oscillations`, `second-order-sys`, `rlc`, `cx-exp`, `sinusoid-resp`, `phasors`, `direct-h`, `tf`, `freq-resp-circuits`, `pole-zero`, `bode`, and `bode-circuits`. The op-amp box reuses `inverting`. The state box reuses `state-space-model`, `ss-solution`, `eig-modes`, `discrete-time`, and `sys-id`. The feedback box reuses `fb-intro`, `loop-gain`, `fb-concepts`, `stability`, `reachability`, and `linearization`.

`opamp-models` stays the transistor small-signal model. It is the out-of-scope expansion of the ideal constraints, so the ideal constraints are a new skill and a prerequisite of that model. `nmos-regions`, `triode`, `square-law`, and `vt` stay the device-physics skills. The switch is the coarser on/off fact those regions start from.

## Outside prerequisites

Charge, field, and potential stay in the electricity course. The transistor small-signal chain stays in the device course. Loop gain stays the feedback skill and is a prerequisite of the inverting amplifier, which this box also contains.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `inverting` | `ideal-opamp-constraints` | The resistor-ratio gain uses the ideal constraints. |
| `opamp-models` | `ideal-opamp-constraints` | A finite-gain model is the next step after the ideal constraints. |
| `nmos-regions` | `mos-switch` | The on and off behavior is the switch, before the full current equations. |
| `triode` | `mos-switch` | The variable-resistor region is the switch when it is on. |

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `mos-switch` | A transistor as a switch | `kirchhoff-loop`, `ohms-law` |
| `cmos-inverter` | A complementary inverter | `mos-switch` |
| `rc-switch-model` | Charging through a switch resistance | `mos-switch`, `rc-transient` |
| `resistor-dac` | A resistor digital-to-analog converter | `mos-switch`, `kirchhoff-junction` |
| `adc-thresholds` | Thresholds of an analog-to-digital conversion | `resistor-dac`, `electric-potential` |

### B2

| id | title | prereqs |
|---|---|---|
| `ideal-opamp-constraints` | Ideal op-amp constraints | `kirchhoff-junction`, `kirchhoff-loop` |
| `noninverting-closed-loop-gain` | The noninverting closed-loop gain | `ideal-opamp-constraints`, `ohms-law` |
| `summing-opamp` | A summing op-amp circuit | `ideal-opamp-constraints`, `kirchhoff-junction` |
| `integrator-opamp` | An op-amp integrator | `ideal-opamp-constraints`, `capacitance` |

The state-space box and the feedback box add no new skills. Their membership is in the course box, and the graph gate on the other two batches checks it. There is no third batch file.

Recommended videos are added in later content batches. This change leaves the field off.
