export const CHARACTERS = Object.freeze([
  Object.freeze({
    id: "gingerbread",
    name: "Hombre de jengibre",
    rarity: "common",
    image: "assets/characters/gingerbread-man.png",
    description: "Una visita dulce recién salida del horno."
  }),
  Object.freeze({
    id: "snowman",
    name: "Muñeco de nieve",
    rarity: "secret",
    image: "assets/characters/snowman.png",
    description: "Una figura oculta entre la nieve, difícil de encontrar."
  }),
  Object.freeze({
    id: "elf",
    name: "Elfo navideño",
    rarity: "rare",
    image: "assets/characters/elf.png",
    description: "¡Ups! Sus bromas traviesas te cuestan 28 puntos de vida.",
    damage: 28
  }),
  Object.freeze({
    id: "grinch",
    name: "Grinch",
    rarity: "epic",
    image: "assets/characters/grinch.png",
    description: "¡El Grinch te ha sorprendido! Pierdes 20 puntos de vida.",
    damage: 20
  }),
  Object.freeze({
    id: "santa",
    name: "Santa Claus",
    rarity: "divine",
    image: "assets/characters/santa-claus.png",
    description: "Una visita divina que aparece en muy pocos regalos."
  }),
  Object.freeze({
    id: "nutcracker",
    name: "Cascanueces",
    rarity: "legendary",
    image: "assets/characters/nutcracker.png",
    description: "Un guardián legendario de la Navidad."
  }),
  Object.freeze({
    id: "mrs-claus",
    name: "Mrs. Claus",
    rarity: "legendary",
    image: "assets/characters/mrs-claus.png",
    description: "La compañera de Santa llega con alegría navideña."
  })
]);

export function getCharactersForRarity(rarity) {
  return CHARACTERS.filter((character) => character.rarity === rarity);
}
