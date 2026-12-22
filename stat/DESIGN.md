# STAT: design

**Pitch.** First-person lab sim. You inherit a condemned-adjacent private lab in **Lower Sump**, a small wet city where every clinic is one bad week from closing. Turn one bench, one microscope and a debt into the city's top lab, one honest result at a time.

**Pillars** (anything that serves none of these gets cut)
1. **Hands, not progress bars.** Every step is 10-40 s of mouse skill.
2. **Your mistakes follow the sample.** A bad smear is really harder to read, not a hidden -10%.
3. **The science is right; the city isn't.** Jokes come from people, never from wrong facts.

**Loop.** Phone order > pick up > check or reject > process > read > report before the timer > pay and reputation > upgrade > automate what has become boring.

## The one job in Milestone 1: CBC smear with differential

| Step | You do | Skill carries forward as |
|---|---|---|
| Receive | Phone pings; walk to the clinic for the tube | Time left |
| Check | Turn the tube in hand: label vs requisition, lavender (EDTA) top, fill line, clots | Accept or reject. A wrong reject also costs you |
| Smear | Place a drop, back the spreader into it, push in one stroke | Speed, angle and steadiness set thickness and feathered edge |
| Stain | Air-dry, then Wright-Giemsa: fix, stain, buffer, rinse | Timing sets colour: too blue, too pink, or washed out |
| Differential | Find the monolayer, focus, tally 100 white cells by key | Your real smear is what you see: overlap, blur, stain tint |
| Report | Enter the diff, flag abnormal findings, send | Graded against the true cells, with fair counting tolerance |
| Spend | Pay arrives; buy one upgrade (better objective *or* stain timer) | The next job feels different |

Every error gives a one-line reason ("Clotted EDTA tube: platelets and cells are trapped, so counts are falsely low").
A first job should take 5-7 minutes; an experienced one about 3.

**Economy.** Pay = base x accuracy x speed. Reputation unlocks clinics. Wrong reports cost money and reputation; repeated ones bring an inspector. Debt interest gives gentle pressure. Running out of money means a worse loan, never a deleted save.

**Look.** Chunky proportions, bevelled edges, about 24 shared palette colours, one master material. Sickly fluorescent green-white inside; sodium orange and pink neon in the rain outside. Characters are big-headed and thick-limbed with simple faces. UI is one phone plus small context hints.

**Tech.** Godot 4.7.2, GDScript, Forward+. SDFGI with thick walls (thin ones leak light), volumetric fog, SSAO, SSR, glow, AgX tonemapping. Quality presets, 1440p native.
- `core/` save, clock, economy, event bus · `jobs/` job state and grading · `minigames/` one scene each · `world/` · `ui/` · `shaders/` · `data/*.json` cases, ranges, tubes, explanations
- A **Specimen** record holds the truth and every quality score, and passes from step to step. Later departments add steps, not new systems.
- Save is versioned JSON. The game validates data files at start and names the bad line. Grading gets automated tests.

**Not doing:** drivable cars, open-world roaming, combat, multiplayer, photorealism, real patient data.

**Main risks**
1. *Counting 100 cells gets dull.* Start with 25 or 50 cells for easy orders; the analyzer later handles normal ones so you only see the odd ones.
2. *Characters are the weakest thing I can make from scratch.* Milestone 1 has one clinic receptionist behind a counter, not a crowd.
3. *Stylized cells must still be identifiable.* You are the judge: I will show you a cell sheet before building the full differential.
4. *Frame rate.* I have no GPU, so only you can confirm 60 fps at 1440p.
