import axios, { type AxiosInstance } from 'axios';
import { API_BASE_URL } from '../../constants';
import {
  NUTRITION_CONFIG,
  NutritionApiError,
  buildNutritionError,
  classifyNutritionError,
  isValidNutritionKey,
  validateDishListResponse,
  validateDishResponse,
  validateIngredientResponse,
  validatePortionRequest,
  validatePortionResponse,
  type DishListResponse,
  type DishResponse,
  type IngredientResponse,
  type PortionRequest,
  type PortionResponse,
} from './nutritionContract';

/**
 * HTTP client riêng cho `/nutrition/*`:
 * - Không gắn Authorization (guest dùng được).
 * - Không gắn 401 logout interceptor (lỗi Nutrition không bao giờ làm logout user).
 * - Timeout 35s phù hợp cold start Render + AI service.
 * - Không tự retry POST tính khẩu phần hay HTTP 429.
 */
export function createNutritionHttpClient(baseURL: string = API_BASE_URL): AxiosInstance {
  return axios.create({
    baseURL,
    timeout: NUTRITION_CONFIG.REQUEST_TIMEOUT_MS,
    headers: { Accept: 'application/json' },
  });
}

export function createNutritionApi(http: AxiosInstance = createNutritionHttpClient()) {
  return {
    async listDishes(signal?: AbortSignal): Promise<DishListResponse> {
      try {
        const res = await http.get('/nutrition/dishes', { signal });
        const valid = validateDishListResponse(res.data);
        if (!valid) {
          throw new NutritionApiError(buildNutritionError('invalid_response', { status: res.status }));
        }
        return valid;
      } catch (err) {
        throw new NutritionApiError(classifyNutritionError(err, 'dish_list'));
      }
    },

    async getDish(
      dishKey: string,
      includeReferenceValues: boolean = false,
      signal?: AbortSignal,
    ): Promise<DishResponse> {
      if (!isValidNutritionKey(dishKey)) {
        throw new NutritionApiError(buildNutritionError('invalid_input'));
      }
      try {
        const params = includeReferenceValues ? { include_reference_values: 'true' } : undefined;
        const res = await http.get(`/nutrition/dishes/${encodeURIComponent(dishKey)}`, {
          params,
          signal,
        });
        const valid = validateDishResponse(res.data, dishKey, includeReferenceValues);
        if (!valid) {
          throw new NutritionApiError(buildNutritionError('invalid_response', { status: res.status }));
        }
        return valid;
      } catch (err) {
        throw new NutritionApiError(classifyNutritionError(err, 'dish'));
      }
    },

    async getIngredient(ingredientId: string, signal?: AbortSignal): Promise<IngredientResponse> {
      if (!isValidNutritionKey(ingredientId)) {
        throw new NutritionApiError(buildNutritionError('invalid_input'));
      }
      try {
        const res = await http.get(`/nutrition/ingredients/${encodeURIComponent(ingredientId)}`, {
          signal,
        });
        const valid = validateIngredientResponse(res.data, ingredientId);
        if (!valid) {
          throw new NutritionApiError(buildNutritionError('invalid_response', { status: res.status }));
        }
        return valid;
      } catch (err) {
        throw new NutritionApiError(classifyNutritionError(err, 'ingredient'));
      }
    },

    async calculatePortion(dishKey: string, request: PortionRequest): Promise<PortionResponse> {
      if (!isValidNutritionKey(dishKey) || !validatePortionRequest(request)) {
        throw new NutritionApiError(buildNutritionError('invalid_input'));
      }
      const body =
        request.unit === 'size'
          ? { unit: 'size', size: request.size }
          : { unit: request.unit, amount: request.amount };

      try {
        const res = await http.post(
          `/nutrition/dishes/${encodeURIComponent(dishKey)}/portion`,
          body,
        );
        const valid = validatePortionResponse(res.data, dishKey, request);
        if (!valid) {
          throw new NutritionApiError(buildNutritionError('invalid_response', { status: res.status }));
        }
        return valid;
      } catch (err) {
        throw new NutritionApiError(classifyNutritionError(err, 'portion'));
      }
    },
  };
}

export const nutritionApi = createNutritionApi();
