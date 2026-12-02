export const ASSETS = Object.freeze({
  gift: "assets/items/gift.png",
  snowGift: "assets/items/snow-gift.png",
  diamond: "assets/items/diamond-star.png",
  star: "assets/items/star.png",
  money: "assets/items/money.png",
  heart: "assets/ui/heart.png",
  hand: "assets/ui/hand.png",
  snowflake: "assets/decoration/snowflake.png"
});

export const GAME = Object.freeze({
  maxHealth: 100,
  snowGiftChance: 0.05,
  diamondChance: 0.012,
  spawnInterval: 1050,
  maxFallingItems: 7,
  leaderboardMinimum: 100,
  revealDuration: 4000,
  rarityRewards: Object.freeze({
    common: Object.freeze({ stars: 5, money: 10 }),
    rare: Object.freeze({ stars: 15, money: 35 }),
    epic: Object.freeze({ stars: 35, money: 90 }),
    legendary: Object.freeze({ stars: 75, money: 180 }),
    secret: Object.freeze({ stars: 90, money: 220 }),
    divine: Object.freeze({ stars: 150, money: 300 })
  })
});

export const FALL_DURATIONS = Object.freeze({
  gift: 8.5,
  snowGift: 6.7,
  diamond: 5.2
});
