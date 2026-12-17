import { createFakeDispatch, dispatchedActions } from '../../util/testHelpers';
import reducer, {
  loadData,
  fetchExecutorsRequest,
  fetchExecutorsSuccess,
  fetchExecutorsError,
  fetchPriceSuccess,
  serverDataReused,
} from './CategoryExecutorsPage.duck';

const executors = [{ id: 'u1', displayName: 'Мастер' }];
const price = { low: 500, high: 2100, median: 1000, offers: 83, tasks: 19 };

const stateWith = pageState => () => ({
  CategoryExecutorsPage: { ...reducer(undefined, {}), ...pageState },
});

const respond = body => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

describe('CategoryExecutorsPage duck', () => {
  beforeEach(() => {
    global.fetch = jest.fn(url =>
      url.includes('/api/category-prices') ? respond({ price }) : respond({ data: executors })
    );
  });
  afterEach(() => {
    delete global.fetch;
  });

  it('loads the executors and the price of a known category', () => {
    const getState = stateWith({});
    const dispatch = createFakeDispatch(getState);

    return loadData({ categoryId: 'repairs_main' }, '', {})(dispatch, getState).then(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost/api/search-executors?category=repairs_main',
        {}
      );
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost/api/category-prices?category=repairs_main',
        {}
      );
      const actions = dispatchedActions(dispatch);
      expect(actions[0]).toEqual(fetchExecutorsRequest('repairs_main'));
      expect(actions).toContainEqual(fetchExecutorsSuccess('repairs_main', executors, false));
      expect(actions).toContainEqual(fetchPriceSuccess('repairs_main', price));
    });
  });

  it('asks a service page for the price of its own subcategory', () => {
    const getState = stateWith({});
    const dispatch = createFakeDispatch(getState);

    return loadData({ categoryId: 'repairs_main', serviceSlug: 'ac-repair' }, '', {})(
      dispatch,
      getState
    ).then(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'http://localhost/api/category-prices?category=repairs_main&subcategory=hvac',
        {}
      );
      expect(dispatchedActions(dispatch)).toContainEqual(
        fetchPriceSuccess('repairs_main/hvac', price)
      );
    });
  });

  it('does not query an unknown category or service', () => {
    const getState = stateWith({});
    const dispatch = createFakeDispatch(getState);

    return Promise.all([
      loadData({ categoryId: 'no_such_category' }, '', {})(dispatch, getState),
      loadData({ categoryId: 'repairs_main', serviceSlug: 'nope' }, '', {})(dispatch, getState),
    ]).then(() => {
      expect(global.fetch).not.toHaveBeenCalled();
      expect(dispatchedActions(dispatch)).toEqual([]);
    });
  });

  it('reuses the list and the price rendered on the server instead of fetching them again', () => {
    const getState = stateWith({
      categoryId: 'repairs_main',
      executors,
      executorsLoaded: true,
      loadedOnServer: true,
      prices: { repairs_main: null },
    });
    const dispatch = createFakeDispatch(getState);

    return loadData({ categoryId: 'repairs_main' }, '', {})(dispatch, getState).then(() => {
      expect(global.fetch).not.toHaveBeenCalled();
      expect(dispatchedActions(dispatch)).toEqual([serverDataReused()]);
    });
  });

  it('reports a failed request in the browser and leaves the price out', () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 429 }));
    const getState = stateWith({});
    const dispatch = createFakeDispatch(getState);

    return loadData({ categoryId: 'repairs_main' }, '', {})(dispatch, getState).then(() => {
      const actions = dispatchedActions(dispatch);
      expect(actions[0]).toEqual(fetchExecutorsRequest('repairs_main'));
      const error = actions.find(action => action.type === fetchExecutorsError('x', null).type);
      expect(error.payload.categoryId).toEqual('repairs_main');
      expect(actions).toContainEqual(fetchPriceSuccess('repairs_main', null));
    });
  });

  describe('reducer', () => {
    it('keeps the shown list while the same category reloads', () => {
      const loaded = reducer(
        reducer(undefined, fetchExecutorsRequest('repairs_main')),
        fetchExecutorsSuccess('repairs_main', executors, true)
      );
      const reloading = reducer(loaded, fetchExecutorsRequest('repairs_main'));

      expect(reloading.executors).toEqual(executors);
      expect(reloading.executorsLoaded).toBe(true);
      expect(reloading.loadedOnServer).toBe(false);
    });

    it('drops the previous list when another category opens', () => {
      const loaded = reducer(
        reducer(undefined, fetchExecutorsRequest('repairs_main')),
        fetchExecutorsSuccess('repairs_main', executors, false)
      );
      const other = reducer(loaded, fetchExecutorsRequest('Delivery'));

      expect(other.executors).toEqual([]);
      expect(other.executorsLoaded).toBe(false);
    });

    it('ignores a late answer for a category the visitor already left', () => {
      const switched = reducer(
        reducer(undefined, fetchExecutorsRequest('repairs_main')),
        fetchExecutorsRequest('Delivery')
      );
      const late = reducer(switched, fetchExecutorsSuccess('repairs_main', executors, false));

      expect(late).toBe(switched);
    });

    it('keeps the prices of every page visited', () => {
      const both = reducer(
        reducer(undefined, fetchPriceSuccess('repairs_main', price)),
        fetchPriceSuccess('repairs_main/hvac', null)
      );
      expect(both.prices).toEqual({ repairs_main: price, 'repairs_main/hvac': null });
    });
  });
});
