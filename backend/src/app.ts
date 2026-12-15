import { publishSocial, socialRealtimeStatusRouter } from './modules/social/realtime.js';
import { createGroupsRouter } from './modules/social/groups.js';
import { createPostsRouter } from './modules/social/posts.routes.js';
import { createInteractionsRouter } from './modules/social/interactions.routes.js';
import { DestinationSearch } from './modules/destination/destination-search.js';
import { MessagingRepository } from './modules/messaging/messaging.repository.js';
import { MessagingService } from './modules/messaging/messaging.service.js';
import { createMessagingRouter } from './modules/messaging/messaging.routes.js';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from './middleware/authenticate.js';
import { AppError } from './shared/errors.js';
import { LocationRepository, LocationService, LocationController, createLocationRouter } from './modules/location/index.js';
import { BudgetRepository, BudgetService, BudgetController, createBudgetRouter } from './modules/budget/index.js';
import { HousingRepository, HousingService, HousingController, createHousingRouter, createEmbeddingTrigger } from './modules/housing/index.js';
import { DestinationService, DestinationController, createDestinationRouter } from './modules/destination/index.js';
import { PlacesService } from './modules/places/index.js';
import { AmenitiesRepository, AmenitiesService, AmenitiesController, createAmenitiesRouter } from './modules/amenities/index.js';
import { FavoritesRepository, FavoritesService, FavoritesController, createFavoritesRouter } from './modules/favorites/index.js';
import { CollectionsRepository, CollectionsService, CollectionsController, createCollectionsRouter } from './modules/collections/index.js';
import { HealthController, createHealthRouter } from './modules/health/index.js';
import { sql } from './infrastructure/database.js';
import { UserRepository, UserService, UserController, createUserRouter } from './modules/user/index.js';
import { AuthRepository, AuthService, AuthController, createAuthRouter } from './modules/auth/index.js';
import { createStorage } from './modules/media/index.js';
import { config } from './config.js';
import { openApiDocument } from './openapi.js';
import { createAssistant, createAssistantModels } from './modules/assistant/index.js';

const app = express();

app.use(express.json());

// Images are stored as keys and turned into URLs at read time, so whatever
// origin the API runs on has to serve MEDIA_ROOT at MEDIA_BASE_URL. In the
// container nginx proxies /media/ to this server.
if (config.mediaBaseUrl.startsWith('/')) {
  app.use(config.mediaBaseUrl, express.static(config.mediaRoot, { maxAge: '7d' }));
}

// --- OpenAPI / Swagger UI ---
app.use('/swagger-ui', swaggerUi.serve, swaggerUi.setup(openApiDocument));
app.get('/api-doc/openapi.json', (_req, res) => { res.json(openApiDocument); });

// --- Dependency wiring ---
const storage = createStorage(config);
const userRepo = new UserRepository(sql, storage);
const authRepo = new AuthRepository(sql, storage);
const authService = new AuthService(userRepo, authRepo, storage);
const authController = new AuthController(authService);
const authenticate = createAuthMiddleware(authService);
const optionalAuth = createOptionalAuthMiddleware(authService);

// --- Location wiring ---
const locationRepo = new LocationRepository(sql);
const locationService = new LocationService(locationRepo);
const locationController = new LocationController(locationService);

// --- Budget wiring ---
const budgetRepo = new BudgetRepository(sql);
const budgetService = new BudgetService(budgetRepo);
const budgetController = new BudgetController(budgetService);

// --- Destination wiring ---
const destinationService = new DestinationService();
const placesService = new PlacesService();

// --- Housing wiring ---
const housingRepo = new HousingRepository(sql, storage);
const housingService = new HousingService(housingRepo, destinationService, storage, placesService, createEmbeddingTrigger(config));
const housingController = new HousingController(housingService, budgetService);
const destinationController = new DestinationController(destinationService, housingService, new DestinationSearch(config.geocodingUrl));

// --- Amenities wiring ---
const amenitiesRepo = new AmenitiesRepository(sql);
const amenitiesService = new AmenitiesService(amenitiesRepo);
const amenitiesController = new AmenitiesController(amenitiesService);

// --- Favorites + collections wiring (both reuse the housing service) ---
const favoritesRepo = new FavoritesRepository(sql);
const favoritesService = new FavoritesService(favoritesRepo, housingService, budgetService);
const favoritesController = new FavoritesController(favoritesService);

const collectionsRepo = new CollectionsRepository(sql);
const collectionsService = new CollectionsService(collectionsRepo, housingService, budgetService);
const collectionsController = new CollectionsController(collectionsService);

const userService = new UserService(userRepo, housingService, budgetService);
const userController = new UserController(userService);

// --- Health wiring ---
const healthController = new HealthController(sql);

// --- Routes ---
app.use(createHealthRouter(healthController));
app.use(socialRealtimeStatusRouter(authenticate));
app.use(createDestinationRouter(destinationController, optionalAuth));
app.use(createAuthRouter(authController, authenticate));
app.use(createLocationRouter(locationController, authenticate));
app.use(createBudgetRouter(budgetController, authenticate));
app.use(createHousingRouter(housingController, authenticate, optionalAuth, housingService));
app.use(createFavoritesRouter(favoritesController, authenticate));
app.use(createCollectionsRouter(collectionsController, authenticate));
app.use(createAmenitiesRouter(amenitiesController, authenticate));
app.use(createUserRouter(userController, authenticate, optionalAuth));

app.use(createPostsRouter(sql, authenticate, publishSocial, storage));
app.use(createInteractionsRouter(sql, authenticate, publishSocial, storage));
app.use(createGroupsRouter(sql, authenticate, publishSocial, storage));
app.use(createMessagingRouter(new MessagingService(new MessagingRepository(sql), housingService, publishSocial), authenticate));

// --- Assistant (additive: owns /api/assistant/* only) ---
const assistantModels = createAssistantModels(config);
app.use(createAssistant({ sql, ...assistantModels, authenticate, housingService, destinationService,
  favoritesService, budgetService, amenitiesService }));

// 404 handler for unknown routes
app.use((_req, _res, next) => {
  next(AppError.notFound('Not found'));
});

// Error handler must be last
app.use(errorHandler);

export { app, authService, budgetService, housingService, destinationService, authenticate };
