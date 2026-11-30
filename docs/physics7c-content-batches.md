# Waves, optics, relativity, and quantum physics content batches

Skill graph for the course box `physics7c`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Waves, optics, relativity, and quantum physics. The selector label is `Physics for Scientists and Engineers: Electromagnetic Waves, Optics, Relativity, and Quantum Physics (Berkeley Physics 7C)`. The catalog description is electromagnetic waves, optics, relativity, and quantum physics. Topic order follows a Spring 2019 week list, checked against a Spring 2018 week list and a Spring 2015 week list: electromagnetic waves, reflection and refraction, thin lenses, interference and diffraction, polarization, the postulates and the Lorentz transformation, momentum and energy, photons and the nucleus, the Bohr atom and matter waves, the Schrödinger equation, and a closing lecture on the equivalence principle. The 2018 list names the uncertainty principle, so that skill is included. The 2015 list marks later optional chapters as not required, so those are not skills.
- **After:** 63 skills, all new. None of the existing wave, field, or calculus skills is the result this course teaches.
- **Schedule check:** the week list is about fourteen content weeks, two lectures in a full week. Waves are one week and six skills. Reflection and refraction are one week and six skills. Thin lenses are one week and five skills. Interference, diffraction, and the polarization lecture are seven skills. The postulates and the Lorentz transformation are two weeks and seven skills. Momentum, energy, and four-vectors are two weeks and eight skills. Photons and the nucleus are two weeks and six skills. The Bohr atom and matter waves are one week and six skills. The Schrödinger equation and the box are one week and six skills. Expectation values, barriers, and the equivalence lecture are six skills. That is 63 skills, about two per lecture.

## Topic boxes

| box | title | skills |
|---|---|---|
| `physics7c/em-waves` | Electromagnetic waves | `em-wave-structure`, `em-wave-speed`, `em-wave-amplitudes`, `poynting-vector`, `radiation-pressure`, `electromagnetic-spectrum` |
| `physics7c/ray-optics` | Reflection and refraction | `ray-model-of-light`, `law-of-reflection`, `index-of-refraction`, `snells-law`, `total-internal-reflection`, `chromatic-dispersion` |
| `physics7c/lenses` | Thin lenses | `thin-lens-equation`, `lateral-magnification`, `principal-ray-diagram`, `real-virtual-images`, `lens-combinations` |
| `physics7c/wave-optics` | Interference, diffraction, and polarization | `huygens-principle`, `double-slit-interference`, `double-slit-spacing`, `single-slit-diffraction`, `rayleigh-criterion`, `linear-polarization`, `malus-law` |
| `physics7c/relativity` | Postulates and the Lorentz transformation | `inertial-frames`, `principle-of-relativity`, `light-speed-postulate`, `relativity-of-simultaneity`, `lorentz-transformation`, `time-dilation`, `length-contraction` |
| `physics7c/relativistic-mechanics` | Relativistic momentum and energy | `relativistic-velocity-addition`, `twin-paradox`, `relativistic-doppler`, `relativistic-momentum`, `relativistic-energy`, `energy-momentum-relation`, `minkowski-interval`, `relativistic-dynamics` |
| `physics7c/photons` | Photons and the nucleus | `rest-energy`, `blackbody-spectrum`, `planck-relation`, `photoelectric-effect`, `compton-scattering`, `rutherford-nucleus` |
| `physics7c/matter-waves` | The Bohr atom and matter waves | `bohr-postulates`, `hydrogen-energy-levels`, `hydrogen-spectrum`, `de-broglie-wavelength`, `electron-diffraction`, `wave-particle-duality` |
| `physics7c/schrodinger` | The Schrödinger equation | `uncertainty-principle`, `wavefunction-probability`, `schrodinger-equation`, `stationary-states`, `infinite-well-energies`, `infinite-well-wavefunctions` |
| `physics7c/measurement` | Measurement, barriers, and equivalence | `expectation-value`, `operators-and-observables`, `potential-step-scattering`, `barrier-tunneling`, `equivalence-principle`, `gravitational-redshift` |

The equivalence lecture is one meeting at the end of the list. It is not its own box. Those two skills sit with measurement and barriers.

## Reused skills

No existing skill is placed in this box. `maxwell-equations` stays the four field equations and is a prerequisite of the wave structure. `traveling-waves` and `wave-superposition` stay the mechanical wave. `doppler-effect` stays the shift of a sound wave. `standing-waves` stays the mechanical standing wave and is a prerequisite of the particle in a box.

## Outside prerequisites

Mechanics and electromagnetism from the previous courses, and the derivative, stay outside this box. The wave skills use the traveling wave and the field equations. The photoelectric effect uses the electric potential. The nuclear atom uses Coulomb's law. Circular orbits are the prerequisite of the Bohr orbit.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `led` | `planck-relation` | The color of the emitted light is the photon energy. |
| `solar-cell` | `photoelectric-effect` | The current starts when a photon frees a carrier. |

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `em-wave-structure` | The structure of an electromagnetic wave | `maxwell-equations`, `traveling-waves` |
| `em-wave-speed` | The speed of an electromagnetic wave | `em-wave-structure` |
| `em-wave-amplitudes` | Electric and magnetic amplitudes | `em-wave-speed` |
| `poynting-vector` | Energy flux of an electromagnetic wave | `em-wave-amplitudes` |
| `radiation-pressure` | Radiation pressure | `poynting-vector` |
| `electromagnetic-spectrum` | The electromagnetic spectrum | `em-wave-speed`, `traveling-waves` |
| `ray-model-of-light` | The ray model of light | `traveling-waves`, `electromagnetic-spectrum` |
| `law-of-reflection` | The law of reflection | `ray-model-of-light` |
| `index-of-refraction` | The index of refraction | `em-wave-speed` |
| `snells-law` | Snell's law | `law-of-reflection`, `index-of-refraction` |
| `total-internal-reflection` | Total internal reflection | `snells-law` |
| `chromatic-dispersion` | Dispersion of light | `index-of-refraction`, `snells-law` |
| `thin-lens-equation` | The thin-lens equation | `snells-law` |
| `lateral-magnification` | Lateral magnification | `thin-lens-equation` |
| `principal-ray-diagram` | Principal rays for a thin lens | `thin-lens-equation` |
| `real-virtual-images` | Real and virtual images | `principal-ray-diagram`, `lateral-magnification` |
| `lens-combinations` | Two thin lenses in a row | `real-virtual-images` |

### B2

| id | title | prereqs |
|---|---|---|
| `huygens-principle` | Huygens's principle | `wave-superposition`, `ray-model-of-light` |
| `double-slit-interference` | Double-slit interference | `huygens-principle` |
| `double-slit-spacing` | Double-slit fringe spacing | `double-slit-interference` |
| `single-slit-diffraction` | Single-slit diffraction | `huygens-principle`, `double-slit-interference` |
| `rayleigh-criterion` | The Rayleigh criterion | `single-slit-diffraction` |
| `linear-polarization` | Linear polarization | `em-wave-structure` |
| `malus-law` | Malus's law | `linear-polarization` |
| `inertial-frames` | Inertial frames | `newton-first-law` |
| `principle-of-relativity` | The principle of relativity | `inertial-frames` |
| `light-speed-postulate` | The light-speed postulate | `principle-of-relativity`, `em-wave-speed` |
| `relativity-of-simultaneity` | Relativity of simultaneity | `light-speed-postulate` |
| `lorentz-transformation` | The Lorentz transformation | `relativity-of-simultaneity` |
| `time-dilation` | Time dilation | `lorentz-transformation` |
| `length-contraction` | Length contraction | `time-dilation` |
| `relativistic-velocity-addition` | Relativistic velocity addition | `lorentz-transformation` |
| `twin-paradox` | The twin paradox | `time-dilation` |
| `relativistic-doppler` | The relativistic Doppler shift | `time-dilation`, `doppler-effect` |
| `relativistic-momentum` | Relativistic momentum | `time-dilation`, `impulse-momentum` |
| `relativistic-energy` | Relativistic energy | `relativistic-momentum`, `work-energy-theorem` |
| `energy-momentum-relation` | Energy, momentum, and rest mass | `relativistic-energy` |
| `minkowski-interval` | The invariant interval | `lorentz-transformation` |
| `relativistic-dynamics` | Force at high speed | `relativistic-momentum`, `newton-second-law` |

### B3

| id | title | prereqs |
|---|---|---|
| `rest-energy` | Rest energy | `relativistic-energy` |
| `blackbody-spectrum` | The blackbody spectrum | `electromagnetic-spectrum`, `temperature-kinetic-energy` |
| `planck-relation` | The energy of a photon | `blackbody-spectrum` |
| `photoelectric-effect` | The photoelectric effect | `planck-relation`, `electric-potential` |
| `compton-scattering` | Compton scattering | `photoelectric-effect`, `energy-momentum-relation` |
| `rutherford-nucleus` | The nuclear atom | `coulombs-law`, `electric-charge` |
| `bohr-postulates` | The Bohr atom | `rutherford-nucleus`, `planck-relation`, `circular-orbits` |
| `hydrogen-energy-levels` | Hydrogen energy levels | `bohr-postulates` |
| `hydrogen-spectrum` | The hydrogen spectrum | `hydrogen-energy-levels`, `planck-relation` |
| `de-broglie-wavelength` | The de Broglie wavelength | `planck-relation`, `impulse-momentum` |
| `electron-diffraction` | Electron diffraction | `de-broglie-wavelength`, `double-slit-interference` |
| `wave-particle-duality` | Wave-particle duality | `photoelectric-effect`, `electron-diffraction` |
| `uncertainty-principle` | The uncertainty principle | `de-broglie-wavelength` |
| `wavefunction-probability` | The wavefunction and probability | `wave-particle-duality` |
| `schrodinger-equation` | The Schrödinger equation | `wavefunction-probability`, `derivative-definition` |
| `stationary-states` | Stationary states | `schrodinger-equation` |
| `infinite-well-energies` | Energies of a particle in a box | `stationary-states`, `standing-waves` |
| `infinite-well-wavefunctions` | Wavefunctions in a box | `infinite-well-energies` |
| `expectation-value` | Expectation values | `wavefunction-probability`, `infinite-well-wavefunctions` |
| `operators-and-observables` | Operators and observables | `expectation-value`, `schrodinger-equation` |
| `potential-step-scattering` | Reflection at a potential step | `stationary-states` |
| `barrier-tunneling` | Tunneling through a barrier | `potential-step-scattering` |
| `equivalence-principle` | The equivalence principle | `newton-gravitation`, `principle-of-relativity` |
| `gravitational-redshift` | Gravitational redshift | `equivalence-principle`, `relativistic-doppler` |

Recommended videos are added in later content batches. This change leaves the field off.
