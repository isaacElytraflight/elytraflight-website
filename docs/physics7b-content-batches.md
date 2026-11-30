# Heat, electricity, and magnetism content batches

Skill graph for the course box `physics7b`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Heat, electricity, and magnetism. The selector label is `Physics for Scientists and Engineers: Heat, Electricity, and Magnetism (Berkeley Physics 7B)`. The catalog description is heat, electricity, and magnetism. Topic order follows a Spring 2020 lecture list, checked against a Spring 2019 lecture list: temperature and kinetic theory, heat and the first law, engines and entropy, charge and field, Gauss's law and potential, capacitance, direct-current circuits, magnetic forces and fields, induction, and time-dependent circuits. The 2019 list names the field equations in the closing week, so that skill is included. A Spring 2025 information sheet still assigns the same volume and the same discussion workbook.
- **After:** 54 skills, all new.
- **Schedule check:** the lecture list is about fourteen content weeks. Temperature and kinetic theory are one week and five skills. Heat, work, and the first law are one week and six skills. Engines and entropy are one week and four skills. Charge and the field are one week and five skills. Flux, Gauss's law, and potential are two weeks and five skills. Capacitors are one week and five skills. Current and direct-current circuits are one week and eight skills. Magnetic force and the field laws are two weeks and six skills. Induction is one week and five skills. Inductance and the time-dependent circuits are the closing week and five skills. That is 54 skills, about two per content week where a week holds several rules, and one skill per single result where the week is one law.

## Topic boxes

| box | title | skills |
|---|---|---|
| `physics7b/temperature` | Temperature and kinetic theory | `thermal-expansion`, `ideal-gas-law`, `kinetic-theory-pressure`, `temperature-kinetic-energy`, `equipartition` |
| `physics7b/heat` | Heat and the first law | `specific-heat`, `calorimetry`, `latent-heat`, `first-law`, `process-work`, `heat-conduction` |
| `physics7b/engines` | Engines and entropy | `heat-engines`, `carnot-efficiency`, `entropy`, `second-law` |
| `physics7b/electrostatics` | Electric charge and field | `electric-charge`, `coulombs-law`, `electric-field`, `continuous-charge-field`, `electric-dipole` |
| `physics7b/gauss` | Gauss's law and potential | `electric-flux`, `gauss-law`, `gauss-law-symmetry`, `electric-potential`, `potential-gradient` |
| `physics7b/capacitors` | Capacitance | `capacitance`, `capacitors-in-series`, `capacitors-in-parallel`, `dielectrics`, `capacitor-energy` |
| `physics7b/dc-circuits` | Direct-current circuits | `electric-current`, `ohms-law`, `resistivity`, `resistors-in-series`, `resistors-in-parallel`, `kirchhoff-junction`, `kirchhoff-loop`, `circuit-power` |
| `physics7b/magnetostatics` | Magnetic forces and fields | `lorentz-force`, `magnetic-dipole-torque`, `hall-effect`, `biot-savart`, `amperes-law`, `amperes-law-applications` |
| `physics7b/induction` | Electromagnetic induction | `faradays-law`, `lenz-law`, `motional-emf`, `inductance`, `inductor-energy` |
| `physics7b/transients` | Time-dependent circuits | `rc-transient`, `rl-transient`, `lc-oscillations`, `displacement-current`, `maxwell-equations` |

## Reused skills

No existing skill is the result this course teaches. The one-dimensional device field stays in the device course and now depends on the electric field and the electric potential. The microscopic current law now depends on Ohm's law. The resistor-capacitor cutoff now depends on the charging transient. Series resonance now depends on the inductor-capacitor oscillation.

`potential-functions` stays the reconstruction of a scalar whose gradient is a given field. `potential-gradient` is the electric field as the downhill direction of the potential, and it depends on the gradient rather than on that reconstruction. `flux-integrals` stays the general surface integral and does not depend on electric flux. `moments-of-inertia` stays the volume integral and does not depend on the particle sum.

## Outside prerequisites

Mechanics skills from the previous course, and calculus skills, stay outside this box. The field-from-potential step uses the gradient. The charging and current transients use exponential growth and decay.

## Reverse wiring

See the table in `docs/math54-content-batches.md`. The edges that start from this course are `electrostatics` on `electric-field` and `electric-potential`, `drude` on `ohms-law`, `rc-lpf` on `rc-transient`, and `rlc` on `lc-oscillations`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `thermal-expansion` | Thermal expansion | none |
| `ideal-gas-law` | The ideal gas law | `thermal-expansion` |
| `kinetic-theory-pressure` | Pressure in kinetic theory | `ideal-gas-law` |
| `temperature-kinetic-energy` | Temperature and molecular energy | `kinetic-theory-pressure` |
| `equipartition` | Equipartition | `temperature-kinetic-energy` |
| `specific-heat` | Specific heat | `thermal-expansion` |
| `calorimetry` | Calorimetry | `specific-heat` |
| `latent-heat` | Latent heat | `specific-heat` |
| `first-law` | The first law of thermodynamics | `ideal-gas-law`, `calorimetry` |
| `process-work` | Work done by a gas | `first-law`, `definite-integral` |
| `heat-conduction` | Heat conduction | `specific-heat` |
| `heat-engines` | Heat engines | `first-law` |
| `carnot-efficiency` | The Carnot efficiency | `heat-engines` |
| `entropy` | Entropy | `heat-engines`, `definite-integral` |
| `second-law` | Entropy of an isolated system | `entropy`, `carnot-efficiency` |

### B2

| id | title | prereqs |
|---|---|---|
| `electric-charge` | Electric charge | `vectors-in-space` |
| `coulombs-law` | Coulomb's law | `electric-charge`, `newton-second-law` |
| `electric-field` | The electric field | `coulombs-law` |
| `continuous-charge-field` | Field of a continuous charge | `electric-field`, `definite-integral` |
| `electric-dipole` | The electric dipole | `electric-field` |
| `electric-flux` | Electric flux | `electric-field`, `dot-product` |
| `gauss-law` | Gauss's law | `electric-flux` |
| `gauss-law-symmetry` | Fields from symmetry | `gauss-law` |
| `electric-potential` | Electric potential | `electric-field`, `variable-force-work` |
| `potential-gradient` | The field from the potential | `electric-potential`, `gradient-partial-derivatives` |
| `capacitance` | Capacitance | `electric-potential`, `gauss-law-symmetry` |
| `capacitors-in-series` | Capacitors in series | `capacitance` |
| `capacitors-in-parallel` | Capacitors in parallel | `capacitors-in-series` |
| `dielectrics` | Dielectrics | `capacitance` |
| `capacitor-energy` | Energy in a capacitor | `capacitance`, `potential-energy` |

### B3

| id | title | prereqs |
|---|---|---|
| `electric-current` | Electric current | `electric-charge`, `derivative-definition` |
| `ohms-law` | Ohm's law | `electric-current`, `electric-potential` |
| `resistivity` | Resistivity | `ohms-law` |
| `resistors-in-series` | Resistors in series | `ohms-law` |
| `resistors-in-parallel` | Resistors in parallel | `resistors-in-series` |
| `kirchhoff-junction` | The junction rule | `electric-current` |
| `kirchhoff-loop` | The loop rule | `kirchhoff-junction`, `electric-potential` |
| `circuit-power` | Power in a circuit element | `ohms-law`, `electric-current` |
| `lorentz-force` | The magnetic force on a charge | `cross-product`, `electric-charge` |
| `magnetic-dipole-torque` | Torque on a magnetic dipole | `lorentz-force`, `torque` |
| `hall-effect` | The Hall effect | `lorentz-force`, `electric-field` |
| `biot-savart` | The Biot-Savart law | `electric-current`, `lorentz-force`, `definite-integral` |
| `amperes-law` | Ampere's law | `electric-current`, `lorentz-force` |
| `amperes-law-applications` | Fields of a wire and a solenoid | `amperes-law` |
| `faradays-law` | Faraday's law | `amperes-law`, `derivative-definition`, `electric-flux` |
| `lenz-law` | Lenz's law | `faradays-law` |
| `motional-emf` | Emf in a moving conductor | `lorentz-force`, `faradays-law` |
| `inductance` | Inductance | `faradays-law` |
| `inductor-energy` | Energy in an inductor | `inductance`, `capacitor-energy` |
| `rc-transient` | Charging a capacitor through a resistor | `kirchhoff-loop`, `ohms-law`, `capacitance`, `exponential-growth-decay` |
| `rl-transient` | Current in a resistor and an inductor | `inductance`, `kirchhoff-loop`, `ohms-law`, `exponential-growth-decay` |
| `lc-oscillations` | Oscillations of an inductor and a capacitor | `inductance`, `capacitor-energy`, `simple-harmonic-motion` |
| `displacement-current` | Displacement current | `amperes-law`, `electric-flux`, `capacitance` |
| `maxwell-equations` | The electromagnetic field equations | `displacement-current`, `faradays-law`, `gauss-law` |

Recommended videos are added in later content batches. This change leaves the field off.
