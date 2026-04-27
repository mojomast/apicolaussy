# Apicola

Apicola is a Vite + React + TypeScript web app that translates honeybee hive dynamics into a practical neighborhood mutual-aid coordinator.

## Implemented instruments

- **Waggle Dance matching** ranks possible helpers for a need using skill fit, resource fit, distance, urgency, trust, availability overlap, and honey-credit balance.
- **Honey Credit ledger** records reciprocal help as non-monetary honey units and computes balances, inequality (Gini), risk, and reciprocity health.
- **Swarm Threshold planner** tracks collective-action commitments and reports whether a proposal is forming, nearly ready, or ready.
- **Hive Health dashboard** summarizes coverage, bottleneck skills, reciprocity, active membership, and urgent unmet needs.

## Install

Dependencies are already installed in the scaffold. If needed:

```bash
npm install
```

## Usage

Start the development server:

```bash
npm run dev
```

Open the Vite URL printed in the terminal. Use the forms to post needs, inspect helper ranking, record honey-credit transfers, and test swarm thresholds.

## Verification

```bash
npm run check
npm test
npm run build
```

## Project structure

- `src/lib/apicola.ts` — pure TypeScript domain logic and sample hive data.
- `src/lib/apicola.test.ts` — Vitest coverage for the matching, ledger, swarm, and dashboard logic.
- `src/App.tsx` — browser UI with forms and visualizations.
- `src/styles.css` — responsive presentation.
