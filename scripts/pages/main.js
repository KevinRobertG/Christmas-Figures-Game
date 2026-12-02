const page = document.body.dataset.page;

const pageLoaders = {
  welcome: () => import("./welcome.js").then((module) => module.setupWelcomePage),
  username: () => import("../account/username-form.js").then((module) => module.setupUsernameForm),
  game: () => import("../game/game-controller.js").then((module) => module.startGame),
  inventory: () => import("../ui/inventory.js").then((module) => module.setupInventoryPage),
  shop: () => import("../ui/shop.js").then((module) => module.setupShopPage),
  profile: () => import("../ui/profile.js").then((module) => module.setupProfilePage),
  "add-friends": () => import("../ui/agg.js").then((module) => module.setupAddFriendsPage),
  friends: () => import("../ui/friends.js").then((module) => module.setupFriendsPage),
  gift: () => import("../ui/gift.js").then((module) => module.setupGiftPage),
  chat: () => import("../ui/chat.js").then((module) => module.setupChatPage),
  pvp: () => import("../ui/pvp.js").then((module) => module.setupPvpPage)
};

async function initializePage() {
  const loadPage = pageLoaders[page];
  const [appearance, setupPage] = await Promise.all([
    import("../core/appearance.js"),
    loadPage ? loadPage() : Promise.resolve(null)
  ]);
  appearance.applyPlayerCosmetic();
  if (setupPage) setupPage();
}

void initializePage().catch((error) => {
  console.error(`No se pudo cargar la página "${page}".`, error);
  const status = document.querySelector('[role="status"]');
  if (status) status.textContent = "No se pudo cargar esta pantalla. Recarga la página e inténtalo de nuevo.";
});
