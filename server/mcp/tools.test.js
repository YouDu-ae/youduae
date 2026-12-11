jest.mock('../db', () => ({ saveTaskLinkDraft: jest.fn(), TASK_LINK_DRAFT_DAYS: 14 }));
jest.mock('../api-util/sdk', () => ({ getAnonymousSdk: jest.fn() }));

const { listCategories, findSpecialists, getPriceEstimate, prepareTask } = require('./tools');

const categories = [
  {
    id: 'repairs_main',
    name: 'Ремонт и строительство',
    subcategories: [{ id: 'hvac', name: 'Кондиционеры' }],
  },
  { id: 'Help_home', name: 'Уборка и помощь в доме', subcategories: [] },
];

const specialist = (id, { verified = false, reviews = 0, rating = 0, completed = 0, services } = {}) => ({
  id,
  displayName: `Мастер ${id}`,
  isVerified: verified,
  reviews: { count: reviews, averageRating: rating },
  completedTasks: completed,
  publicData: services ? { subcategories: JSON.stringify(services) } : {},
});

const fakeDeps = (overrides = {}) => ({
  loadCategories: async () => categories,
  getRecommendableExecutors: jest.fn(async () => ({
    data: [specialist('a', { verified: true, reviews: 3, rating: 4.7, completed: 5 }), specialist('b')],
  })),
  getPriceHint: jest.fn(async () => null),
  saveDraft: jest.fn(async () => {}),
  newToken: () => 'tok_abcdefghijklmnopqrst',
  ...overrides,
});

describe('listCategories', () => {
  it('names every category with its subcategories', async () => {
    await expect(listCategories({}, fakeDeps())).resolves.toEqual({ ok: true, categories });
  });
});

describe('findSpecialists', () => {
  it('lists the best specialists of the category with links to their profiles', async () => {
    const deps = fakeDeps();
    const result = await findSpecialists({ category: 'repairs_main' }, deps);

    expect(deps.getRecommendableExecutors).toHaveBeenCalledWith('repairs_main');
    expect(result).toEqual({
      ok: true,
      category: { id: 'repairs_main', name: 'Ремонт и строительство' },
      subcategory: null,
      total_specialists: 2,
      note: expect.stringContaining('agreed to be recommended with AI'),
      specialists: [
        {
          name: 'Мастер a',
          verified: true,
          rating: 4.7,
          reviews: 3,
          completed_tasks: 5,
          profile_url: 'https://youdu.ae/u/a?utm_source=chatgpt&utm_medium=plugin',
        },
        {
          name: 'Мастер b',
          verified: false,
          rating: null,
          reviews: 0,
          completed_tasks: 0,
          profile_url: 'https://youdu.ae/u/b?utm_source=chatgpt&utm_medium=plugin',
        },
      ],
      category_url: 'https://youdu.ae/category/repairs_main?utm_source=chatgpt&utm_medium=plugin',
    });
  });

  it('returns no more than asked for and never more than ten', async () => {
    const many = Array.from({ length: 15 }, (_, i) => specialist(`s${i}`));
    const deps = fakeDeps({ getRecommendableExecutors: async () => ({ data: many }) });

    expect((await findSpecialists({ category: 'repairs_main', limit: 1 }, deps)).specialists).toHaveLength(1);
    expect((await findSpecialists({ category: 'repairs_main', limit: 50 }, deps)).specialists).toHaveLength(10);
    expect((await findSpecialists({ category: 'repairs_main' }, deps)).total_specialists).toBe(15);
  });

  it('narrows the list to the specialists who offer the subcategory', async () => {
    const deps = fakeDeps({
      getRecommendableExecutors: async () => ({
        data: [
          specialist('a', { services: { repairs_main: ['plumbing'] } }),
          specialist('b', { services: { repairs_main: ['hvac', 'plumbing'] } }),
          specialist('c'),
        ],
      }),
    });
    const result = await findSpecialists({ category: 'repairs_main', subcategory: 'hvac' }, deps);

    expect(result.subcategory).toEqual({ id: 'hvac', name: 'Кондиционеры' });
    expect(result.specialists.map(item => item.name)).toEqual(['Мастер b']);
    expect(result.total_specialists).toBe(1);
  });

  it('says so when nobody offers the service yet and points to posting a task', async () => {
    const result = await findSpecialists({ category: 'repairs_main', subcategory: 'hvac' }, fakeDeps());

    expect(result).toMatchObject({ ok: true, total_specialists: 0, specialists: [] });
    expect(result.note).toContain('prepare_task');
  });

  it('rejects a subcategory of another category', async () => {
    const deps = fakeDeps();
    const result = await findSpecialists({ category: 'Help_home', subcategory: 'hvac' }, deps);

    expect(result).toEqual({ ok: false, error: expect.stringContaining('list_categories') });
    expect(deps.getRecommendableExecutors).not.toHaveBeenCalled();
  });

  it('points to list_categories for a category that does not exist', async () => {
    const deps = fakeDeps();
    const result = await findSpecialists({ category: 'plumbing' }, deps);

    expect(result).toEqual({ ok: false, error: expect.stringContaining('list_categories') });
    expect(deps.getRecommendableExecutors).not.toHaveBeenCalled();
  });
});

describe('getPriceEstimate', () => {
  it('gives the usual range with what it rests on', async () => {
    const deps = fakeDeps({
      getPriceHint: jest.fn(async () => ({
        low: 250,
        high: 450,
        median: 300,
        recommended: 250,
        basis: 'subcategory',
        currency: 'AED',
        offers: 40,
        tasks: 14,
        specialists: 9,
      })),
    });
    const result = await getPriceEstimate({ category: 'repairs_main', subcategory: 'hvac' }, deps);

    expect(deps.getPriceHint).toHaveBeenCalledWith({ category: 'repairs_main', subcategory: 'hvac' });
    expect(result).toMatchObject({
      ok: true,
      available: true,
      category: { id: 'repairs_main', name: 'Ремонт и строительство' },
      subcategory: { id: 'hvac', name: 'Кондиционеры' },
      low: 250,
      high: 450,
      median: 300,
      currency: 'AED',
      basis: 'subcategory',
      based_on: { offers: 40, tasks: 14, specialists: 9 },
      period_months: 12,
    });
  });

  it('says so when there are too few offers to name a price', async () => {
    const result = await getPriceEstimate({ category: 'Help_home' }, fakeDeps());

    expect(result).toMatchObject({ ok: true, available: false, subcategory: null });
    expect(result.low).toBeUndefined();
  });

  it('refuses a subcategory of another category', async () => {
    const deps = fakeDeps();
    const result = await getPriceEstimate({ category: 'Help_home', subcategory: 'hvac' }, deps);

    expect(result.ok).toBe(false);
    expect(deps.getPriceHint).not.toHaveBeenCalled();
  });
});

describe('prepareTask', () => {
  const task = {
    title: 'Почистить кондиционер',
    description: 'Две сплит-системы в квартире, капает вода из внутреннего блока.',
    category: 'repairs_main',
    subcategory: 'hvac',
    budget_aed: 300,
    deadline: 'week',
  };

  it('saves the task in the form of the site’s wizard and links to it', async () => {
    const deps = fakeDeps();
    const result = await prepareTask(task, deps);

    expect(deps.saveDraft).toHaveBeenCalledWith({
      token: 'tok_abcdefghijklmnopqrst',
      source: 'chatgpt',
      fields: {
        title: task.title,
        description: task.description,
        category: 'repairs_main',
        subcategory: 'hvac',
        deadline: 'week',
        price: 300,
      },
    });
    expect(result).toMatchObject({
      ok: true,
      url: 'https://youdu.ae/l/new?draft=tok_abcdefghijklmnopqrst&utm_source=chatgpt&utm_medium=plugin',
      expires_in_days: 14,
      task: {
        title: task.title,
        category: 'Ремонт и строительство',
        subcategory: 'Кондиционеры',
        budget_aed: 300,
        deadline: 'week',
      },
    });
    expect(result.next_steps).toMatch(/not published/);
  });

  it('leaves the budget and the deadline to the form when the user has not named them', async () => {
    const deps = fakeDeps();
    const { budget_aed: budget, deadline, subcategory, ...required } = task;
    const result = await prepareTask(required, deps);

    expect(result.task).toMatchObject({ subcategory: null, budget_aed: null, deadline: null });
    expect(deps.saveDraft.mock.calls[0][0].fields).toEqual({
      title: task.title,
      description: task.description,
      category: 'repairs_main',
    });
  });

  it('names every field to fix, in the argument names ChatGPT used', async () => {
    const deps = fakeDeps();
    const result = await prepareTask(
      { ...task, title: 'Кран', category: 'repairs_main', subcategory: 'tiles', budget_aed: -5 },
      deps
    );

    expect(result).toEqual({
      ok: false,
      errors: {
        title: expect.stringContaining('5 to 100'),
        subcategory: expect.any(String),
        budget_aed: expect.stringContaining('AED'),
      },
    });
    expect(deps.saveDraft).not.toHaveBeenCalled();
  });

  it('does not prepare a task without a description', async () => {
    const deps = fakeDeps();
    const result = await prepareTask({ ...task, description: '' }, deps);

    expect(result.ok).toBe(false);
    expect(result.errors).toHaveProperty('description');
    expect(deps.saveDraft).not.toHaveBeenCalled();
  });
});
