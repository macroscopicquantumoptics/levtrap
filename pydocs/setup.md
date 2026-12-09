# The setup

A setup is plain JSON: a particle, an environment and a trap made of fields.
SI units throughout (charge in elementary charges). Unknown keys are kept and
reported, never dropped. `levtrap.setup.parse` validates a setup and fills
in every default; the same shape as a JSON Schema is
[`setup.schema.json`](setup.schema.json), for other tools and editors. This
page is generated from that schema.

<!-- setup-keys -->
