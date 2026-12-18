export const directions = {
  campus: {name:"Field Notes", description:"An editorial introduction through one after-hours classroom.", alt:"One illuminated classroom in a brick campus building at dusk"},
  atlas: {name:"Floor Atlas", description:"Explore a building through room-level meter readings.", alt:"Cutaway paper model of a floor with a cobalt-blue room"},
  ledger: {name:"Energy Ledger", description:"Start with a tariff decision and work back to the schedule.", alt:"Three small stacks of rupee coins on pink paper"},
  works: {name:"Shift Works", description:"Test limited power against a real operating constraint.", alt:"Yellow cooling fins on an industrial electric motor"}
} as const;
export type Theme = keyof typeof directions;
