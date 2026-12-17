import React, { useState, useEffect, useRef } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  Page,
  LayoutSingleColumn,
  PrimaryButton,
  SecondaryButton,
  CategorySpecialistsCard,
  VoiceIntake,
} from '../../components';
import TopbarContainer from '../TopbarContainer/TopbarContainer';
import { useConfiguration } from '../../context/configurationContext';
import {
  saveGuestListingData,
  getGuestListingData,
  saveImagesToStorage,
} from '../../util/guestListingStorage';
import LocationAutocompleteInputImpl from '../../components/LocationAutocompleteInput/LocationAutocompleteInputImpl';
import { parse } from '../../util/urlHelpers';
import { fetchTaskLinkDraft } from '../../util/api';

import css from './GuestListingWizard.module.css';

const STEPS = {
  TITLE: 'title',
  DETAILS: 'details',
  LOCATION: 'location',
  PRICING: 'pricing',
  PHOTOS: 'photos',
};

const STEP_ORDER = [STEPS.TITLE, STEPS.DETAILS, STEPS.LOCATION, STEPS.PRICING, STEPS.PHOTOS];

// Photos travel to the server as base64 inside a single JSON request, so the
// count has to stay within the server's body limit even after compression.
const MAX_PHOTOS = 8;

// Столько символов названия влезает в строку статуса, не переводя её на вторую строку
const MAX_TITLE_IN_STATUS = 30;

/**
 * Что мешает уйти с шага дальше: { поле: ключ сообщения GuestListingWizard.* }.
 * Те же правила для «Далее» и для голосового помощника, который сам переводит
 * мастер на следующий шаг.
 */
const stepErrorKeys = (step, data) => {
  const errors = {};

  switch (step) {
    case STEPS.TITLE: {
      const title = (data.title || '').trim();
      if (title.length < 5) {
        errors.title = 'titleTooShort';
      } else if (title.length > 100) {
        errors.title = 'titleTooLong';
      }
      const description = (data.description || '').trim();
      if (description.length < 20) {
        errors.description = 'descriptionTooShort';
      } else if (description.length > 5000) {
        errors.description = 'descriptionTooLong';
      }
      break;
    }

    case STEPS.DETAILS:
      if (!data.category) {
        errors.category = 'categoryRequired';
      }
      // subcategory and paymentMethod are optional
      if (!data.deadline) {
        errors.deadline = 'deadlineRequired';
      }
      break;

    case STEPS.LOCATION:
      if (!data.location?.selectedPlace?.address) {
        errors.location = 'locationRequired';
      }
      break;

    case STEPS.PRICING: {
      const priceNum = parseFloat(data.price);
      if (!data.price || isNaN(priceNum) || priceNum <= 0) {
        errors.price = 'priceInvalid';
      } else if (priceNum > 1000000) {
        errors.price = 'priceTooHigh';
      }
      break;
    }

    default:
      break;
  }

  return errors;
};

const isStepComplete = (step, data) => Object.keys(stepErrorKeys(step, data)).length === 0;

const voiceScreenFor = (step, data) => ({
  step,
  number: STEP_ORDER.indexOf(step) + 1,
  total: STEP_ORDER.length,
  missing: Object.keys(stepErrorKeys(step, data)),
});

const GuestListingWizard = () => {
  const history = useHistory();
  const location = useLocation();
  const config = useConfiguration();
  const intl = useIntl();
  const t = (id, values) => intl.formatMessage({ id: `GuestListingWizard.${id}` }, values);
  
  // Мастер один для всех: гость в конце регистрируется, авторизованный публикует сразу.
  // Раньше зарегистрированных уводило в шаблонный мастер Sharetribe, где не было
  // фотографий и нельзя было пропустить цену.
  const isAuthenticated = !!useSelector(state => state.user.currentUser)?.id;

  // Получаем категории из конфигурации Sharetribe
  const categoryConfiguration = config?.categoryConfiguration || {};
  const categories = categoryConfiguration.categories || [];
  
  const [currentStep, setCurrentStep] = useState(STEPS.TITLE);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: '',
    subcategory: '',
    deadline: '',
    paymentMethod: '',
    location: null,
    price: '',
    images: [],
  });
  const [errors, setErrors] = useState({});
  const [availableSubcategories, setAvailableSubcategories] = useState([]);
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [draftSaveError, setDraftSaveError] = useState(null);
  const [draftLoaded, setDraftLoaded] = useState(false);

  // The voice assistant fills fields from async callbacks, sometimes twice
  // before a re-render; it has to build on the latest form, not a stale one.
  const formDataRef = useRef(formData);
  formDataRef.current = formData;
  const currentStepRef = useRef(currentStep);
  currentStepRef.current = currentStep;

  // Загружаем сохраненные данные при монтировании
  useEffect(() => {
    let cancelled = false;

    const applySavedData = savedData => {
      // Get title from URL query parameter
      const queryParams = parse(location.search);
      const titleFromUrl = queryParams.title || '';
      // Страница услуги открывает мастер с уже выбранной услугой:
      // /l/new?category=repairs_main&subcategory=hvac. Как и название, адрес важнее черновика.
      const urlCategory = categories.find(cat => cat.id === queryParams.category);
      const categoryFromUrl = urlCategory
        ? {
            category: urlCategory.id,
            subcategory: (urlCategory.subcategories || []).some(
              sub => sub.id === queryParams.subcategory
            )
              ? queryParams.subcategory
              : '',
          }
        : null;

      if (savedData) {
        setFormData({
          title: titleFromUrl || savedData.title || '', // URL title has priority
          description: savedData.description || '',
          category: categoryFromUrl ? categoryFromUrl.category : savedData.category || '',
          subcategory: categoryFromUrl ? categoryFromUrl.subcategory : savedData.subcategory || '',
          deadline: savedData.deadline || '',
          paymentMethod: savedData.paymentMethod || '',
          location: savedData.location || null,
          price: savedData.price || '',
          images: savedData.images || [],
          voiceSessionId: savedData.voiceSessionId || '',
          linkDraftToken: savedData.linkDraftToken || '',
        });

        // Если есть сохраненная категория, загружаем подкатегории
        const savedCategoryId = categoryFromUrl ? categoryFromUrl.category : savedData.category;
        if (savedCategoryId) {
          const selectedCategory = categories.find(cat => cat.id === savedCategoryId);
          if (selectedCategory?.subcategories) {
            setAvailableSubcategories(selectedCategory.subcategories);
          }
        }
      } else if (titleFromUrl || categoryFromUrl) {
        // If no saved data but there is title or category from URL
        setFormData(prev => ({
          ...prev,
          ...(titleFromUrl ? { title: titleFromUrl } : {}),
          ...(categoryFromUrl || {}),
        }));
        if (categoryFromUrl) {
          setAvailableSubcategories(urlCategory.subcategories || []);
        }
      }

      setDraftLoaded(true);
    };

    // A task prepared in ChatGPT is a new task: it replaces an unfinished one
    // rather than borrowing its address and photos. linkDraftToken marks it as
    // applied, so a reload keeps the person's edits instead of refilling the form.
    const applyLinkDraft = (fields, token) => {
      setFormData({
        title: fields.title || '',
        description: fields.description || '',
        category: fields.category || '',
        subcategory: fields.subcategory || '',
        deadline: fields.deadline || '',
        paymentMethod: '',
        location: null,
        price: fields.price || '',
        images: [],
        voiceSessionId: '',
        linkDraftToken: token,
      });
      const selectedCategory = categories.find(cat => cat.id === fields.category);
      setAvailableSubcategories(selectedCategory?.subcategories || []);
      setDraftLoaded(true);
    };

    const draftToken = String(parse(location.search).draft || '');
    const readLinkDraft = draftToken
      ? fetchTaskLinkDraft(draftToken)
          .then(response => response?.fields || null)
          .catch(() => null)
      : Promise.resolve(null);

    const readSavedData = getGuestListingData().catch(error => {
      console.error('Не удалось прочитать черновик задания:', error);
      return null;
    });

    Promise.all([readSavedData, readLinkDraft]).then(([savedData, linkFields]) => {
      if (cancelled) {
        return;
      }
      if (linkFields && savedData?.linkDraftToken !== draftToken) {
        applyLinkDraft(linkFields, draftToken);
      } else {
        applySavedData(savedData);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [categories, location.search]);

  // Сохраняем данные при каждом изменении
  useEffect(() => {
    // До окончания чтения писать нельзя: пустая начальная форма затрёт черновик
    if (!draftLoaded) {
      return;
    }

    saveGuestListingData(formData)
      .then(() => setDraftSaveError(null))
      .catch(error => {
        console.error('Не удалось сохранить черновик задания:', error);
        setDraftSaveError(t('draftSaveError'));
      });
  }, [draftLoaded, formData]);

  const getCurrentStepIndex = () => STEP_ORDER.indexOf(currentStep);

  const isFirstStep = () => getCurrentStepIndex() === 0;
  const isLastStep = () => getCurrentStepIndex() === STEP_ORDER.length - 1;

  const handleNext = () => {
    if (validateCurrentStep()) {
      const nextIndex = getCurrentStepIndex() + 1;
      if (nextIndex < STEP_ORDER.length) {
        setCurrentStep(STEP_ORDER[nextIndex]);
      }
    }
  };

  const handlePrevious = () => {
    const prevIndex = getCurrentStepIndex() - 1;
    if (prevIndex >= 0) {
      setCurrentStep(STEP_ORDER[prevIndex]);
    }
  };

  const validateCurrentStep = () => {
    const newErrors = {};
    Object.entries(stepErrorKeys(currentStep, formData)).forEach(([field, messageKey]) => {
      newErrors[field] = t(messageKey);
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // What the voice assistant should know is already filled in.
  const voiceCurrentFields = {
    title: formData.title,
    description: formData.description,
    category: formData.category,
    subcategory: formData.subcategory,
    deadline: formData.deadline,
    paymentMethod: formData.paymentMethod,
    address: formData.location?.selectedPlace?.address || formData.location?.address,
    price: formData.price,
  };

  // Помощник вписывает поля прямо во время разговора. Фотографии он не трогает:
  // их голосом не добавить, а уже выбранные снимки терять нельзя. Автосохранение
  // запишет черновик само. Шаг, который стал заполненным, мастер пролистывает
  // вперёд, как по «Далее», но назад сам не уходит: правку раннего шага человек
  // увидит, когда к нему вернётся.
  const applyVoiceFields = (fields, { sessionId }) => {
    const prev = formDataRef.current;
    const next = { ...prev, ...fields, images: prev.images, voiceSessionId: sessionId };
    if (fields.category !== undefined && fields.category !== prev.category) {
      next.subcategory = fields.subcategory || '';
    }
    formDataRef.current = next;
    setFormData(next);

    const selectedCategory = categories.find(cat => cat.id === next.category);
    setAvailableSubcategories(selectedCategory?.subcategories || []);
    setErrors(prevErrors => {
      const remaining = { ...prevErrors };
      Object.keys(fields).forEach(field => delete remaining[field]);
      return remaining;
    });

    let index = STEP_ORDER.indexOf(currentStepRef.current);
    while (index < STEP_ORDER.length - 1 && isStepComplete(STEP_ORDER[index], next)) {
      index += 1;
    }
    const step = STEP_ORDER[index];
    currentStepRef.current = step;
    setCurrentStep(step);

    return voiceScreenFor(step, next);
  };

  const handleFieldChange = (field, value) => {
    setFormData(prev => {
      const updatedData = {
        ...prev,
        [field]: value,
      };
      
      // Если изменилась категория, загружаем подкатегории и сбрасываем subcategory
      if (field === 'category') {
        const selectedCategory = categories.find(cat => cat.id === value);
        const subcats = selectedCategory?.subcategories || [];
        setAvailableSubcategories(subcats);
        updatedData.subcategory = ''; // сбрасываем выбранную подкатегорию
      }
      
      return updatedData;
    });
    
    // Очищаем ошибку для этого поля
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  const handleImagesChange = async (files) => {
    if (!files || files.length === 0) return;

    const currentImages = formData.images || [];
    const freeSlots = MAX_PHOTOS - currentImages.length;

    if (freeSlots <= 0) {
      setErrors(prev => ({ ...prev, images: t('photosLimit', { max: MAX_PHOTOS }) }));
      return;
    }

    const accepted = files.slice(0, freeSlots);

    setIsUploadingImages(true);
    try {
      const imagesData = await saveImagesToStorage(accepted);
      // Добавляем новые фото к существующим
      const updatedImages = [...currentImages, ...imagesData];
      handleFieldChange('images', updatedImages);

      if (files.length > accepted.length) {
        setErrors(prev => ({
          ...prev,
          images: t('photosPartiallyAdded', {
            added: accepted.length,
            total: files.length,
            max: MAX_PHOTOS,
          }),
        }));
      }
    } catch (error) {
      console.error('❌ Error uploading images:', error);
      setErrors(prev => ({ ...prev, images: t('imageUploadError') }));
    } finally {
      setIsUploadingImages(false);
    }
  };

  const handleRemoveImage = (indexToRemove) => {
    const updatedImages = formData.images.filter((_, index) => index !== indexToRemove);
    handleFieldChange('images', updatedImages);
  };

  const handleFinish = async () => {
    if (validateCurrentStep()) {
      // Дожидаемся записи: /post-from-draft читает черновик сразу на монтировании,
      // и уйти туда раньше сохранения — значит опубликовать задание без фотографий
      try {
        await saveGuestListingData(formData);
        setDraftSaveError(null);
      } catch (error) {
        console.error('Не удалось сохранить черновик перед публикацией:', error);
        setDraftSaveError(t('finishSaveError'));
        return;
      }

      if (isAuthenticated) {
        history.push('/post-from-draft');
        return;
      }

      // Гостя сначала на регистрацию заказчиком, оттуда он вернётся к публикации
      history.push({
        pathname: '/signup/provider',
        state: { from: '/post-from-draft' }
      });
    }
  };

  // Название показываем укороченным: иначе строка статуса растёт в высоту прямо
  // во время набора, форма уезжает вниз, и мобильный браузер догоняет курсор.
  const statusTitle = () => {
    const title = formData.title.trim();
    if (!title) {
      return '..........';
    }
    return title.length > MAX_TITLE_IN_STATUS
      ? `${title.slice(0, MAX_TITLE_IN_STATUS).trimEnd()}…`
      : title;
  };

  const getCompletionPercentage = () => {
    let filledFields = 0;
    let totalFields = 8; // title, description, category, deadline, location, price, images (7 + subcategory/paymentMethod optional)
    
    if (formData.title && formData.title.trim()) filledFields++;
    if (formData.description && formData.description.trim()) filledFields++;
    if (formData.category) filledFields++;
    if (formData.subcategory) filledFields++; // optional
    if (formData.deadline) filledFields++;
    if (formData.paymentMethod) filledFields++; // optional
    if (formData.location && formData.location.address) filledFields++;
    if (formData.price) filledFields++;
    if (formData.images && formData.images.length > 0) filledFields++;
    
    return Math.round((filledFields / totalFields) * 100);
  };

  const getStepLabel = (step) => {
    switch (step) {
      case STEPS.TITLE:
        return t('titleStepTitle');
      case STEPS.DETAILS:
        return t('detailsStepTitle');
      case STEPS.LOCATION:
        return t('stepLocation');
      case STEPS.PRICING:
        return t('pricingStepTitle');
      case STEPS.PHOTOS:
        return t('photosStepTitle');
      default:
        return '';
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case STEPS.TITLE:
        return (
          <div className={css.stepContent}>
            <div className={css.stepHeader}>
              <h2 className={css.stepTitle}>{t('titleStepTitle')}</h2>
            </div>

            <div className={css.field}>
              <label className={css.label}>
                {t('titleLabel')}
              </label>
              <input
                type="text"
                className={css.input}
                value={formData.title || ''}
                onChange={(e) => handleFieldChange('title', e.target.value)}
                placeholder={t('titlePlaceholder')}
              />
              {errors.title && <div className={css.error}>{errors.title}</div>}
            </div>

            <div className={css.field}>
              <label className={css.label}>
                {t('descriptionLabel')}
              </label>
              <textarea
                className={css.textarea}
                value={formData.description || ''}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                placeholder={t('descriptionPlaceholder')}
                rows={2}
              />
              {errors.description && <div className={css.error}>{errors.description}</div>}
            </div>

            <div className={css.actions}>
              {!isFirstStep() && (
                <SecondaryButton onClick={handlePrevious}>
                  {t('back')}
                </SecondaryButton>
              )}
              <PrimaryButton onClick={handleNext}>
                {t('next')}
              </PrimaryButton>
            </div>
          </div>
        );

      case STEPS.DETAILS:
        return (
          <div className={css.stepContent}>
            <div className={css.stepHeader}>
              <h2 className={css.stepTitle}>{t('detailsStepTitle')}</h2>
            </div>

            <div className={css.field}>
              <label className={css.label}>
                {t('categoryLabel')}
              </label>
              <select
                className={css.select}
                value={formData.category || ''}
                onChange={(e) => handleFieldChange('category', e.target.value)}
              >
                <option value="">{t('categoryPlaceholder')}</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {errors.category && <div className={css.error}>{errors.category}</div>}
            </div>

            {availableSubcategories.length > 0 && (
              <div className={css.field}>
                <label className={css.label}>
                  {t('subcategoryLabel')}
                </label>
                <select
                  className={css.select}
                  value={formData.subcategory || ''}
                  onChange={(e) => handleFieldChange('subcategory', e.target.value)}
                >
                  <option value="">{t('subcategoryPlaceholder')}</option>
                  {availableSubcategories.map(subcat => (
                    <option key={subcat.id} value={subcat.id}>
                      {subcat.name}
                    </option>
                  ))}
                </select>
                {errors.subcategory && <div className={css.error}>{errors.subcategory}</div>}
              </div>
            )}

            <div className={css.field}>
              <label className={css.label}>
                {t('deadlineLabel')}
              </label>
              <select
                className={css.select}
                value={formData.deadline || ''}
                onChange={(e) => handleFieldChange('deadline', e.target.value)}
              >
                <option value="">{t('deadlinePlaceholder')}</option>
                {['today', 'tomorrow', 'week', 'long-term'].map(option => (
                  <option key={option} value={option}>
                    {intl.formatMessage({ id: `CustomExtendedDataField.deadline.${option}` })}
                  </option>
                ))}
              </select>
              {errors.deadline && <div className={css.error}>{errors.deadline}</div>}
            </div>

            <div className={css.field}>
              <label className={css.label}>
                {t('paymentMethodLabel')}
              </label>
              <select
                className={css.select}
                value={formData.paymentMethod || ''}
                onChange={(e) => handleFieldChange('paymentMethod', e.target.value)}
              >
                <option value="">{t('paymentMethodPlaceholder')}</option>
                {['cash', 'bank-transfer'].map(option => (
                  <option key={option} value={option}>
                    {intl.formatMessage({ id: `CustomExtendedDataField.paymentMethod.${option}` })}
                  </option>
                ))}
              </select>
              {errors.paymentMethod && <div className={css.error}>{errors.paymentMethod}</div>}
              <div className={css.paymentWarning}>
                <strong>{t('paymentWarningTitle')}</strong><br />
                {t('paymentWarningText')}
              </div>
            </div>

            <div className={css.actions}>
              {!isFirstStep() && (
                <SecondaryButton onClick={handlePrevious}>
                  {t('back')}
                </SecondaryButton>
              )}
              <PrimaryButton onClick={handleNext}>
                {t('next')}
              </PrimaryButton>
            </div>
          </div>
        );

      case STEPS.LOCATION:
        return (
          <div className={css.stepContent}>
            <div className={css.stepHeader}>
              <h2 className={css.stepTitle}>{t('locationStepTitle')}</h2>
            </div>
            
            <div className={css.field}>
              <label className={css.label}>
                {t('locationLabel')}
              </label>
              <LocationAutocompleteInputImpl
                rootClassName={css.locationAddress}
                inputClassName={css.locationAutocompleteInput}
                iconClassName={css.locationAutocompleteInputIcon}
                predictionsClassName={css.predictionsRoot}
                validClassName={css.validLocation}
                useDarkText={true}
                placeholder={t('locationPlaceholder')}
                input={{
                  name: 'location',
                  value: formData.location || { search: '', predictions: [], selectedPlace: null },
                  onChange: (value) => {
                    // Сохраняем полный объект location
                    handleFieldChange('location', value);
                  },
                  onFocus: () => {},
                  onBlur: () => {},
                }}
                meta={{
                  valid: !errors.location,
                  touched: !!formData.location,
                }}
                config={config}
              />
              {errors.location && <div className={css.error}>{errors.location}</div>}
            </div>

            <div className={css.actions}>
              {!isFirstStep() && (
                <SecondaryButton onClick={handlePrevious}>
                  {t('back')}
                </SecondaryButton>
              )}
              <PrimaryButton onClick={handleNext}>
                {t('next')}
              </PrimaryButton>
            </div>
          </div>
        );

      case STEPS.PRICING:
        return (
          <div className={css.stepContent}>
            <div className={css.stepHeader}>
              <h2 className={css.stepTitle}>{t('pricingStepTitle')}</h2>
            </div>
            
            <div className={css.field}>
              <label className={css.label}>
                {t('priceLabel')}
              </label>
              <input
                type="number"
                className={css.input}
                value={formData.price || ''}
                onChange={(e) => handleFieldChange('price', e.target.value)}
                placeholder="1000"
                min="0"
                step="10"
              />
              {errors.price && <div className={css.error}>{errors.price}</div>}
            </div>

            <div className={css.infoBox}>
              💡 {t('pricingInfo')}
            </div>

            <div className={css.actions}>
              {!isFirstStep() && (
                <SecondaryButton onClick={handlePrevious}>
                  {t('back')}
                </SecondaryButton>
              )}
              <PrimaryButton onClick={handleNext}>
                {t('next')}
              </PrimaryButton>
            </div>
          </div>
        );

      case STEPS.PHOTOS:
        return (
          <div className={css.stepContent}>
            <div className={css.stepHeader}>
              <h2 className={css.stepTitle}>{t('photosStepTitle')}</h2>
            </div>
            
            <div className={css.field}>
              <label className={css.label}>
                {formData.images && formData.images.length > 0
                  ? t('photosLabelWithCount', { count: formData.images.length, max: MAX_PHOTOS })
                  : t('photosLabelEmpty', { max: MAX_PHOTOS })}
              </label>
              <div className={css.fileInputWrapper}>
                <input
                  type="file"
                  id="photo-upload"
                  className={css.fileInputHidden}
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleImagesChange(Array.from(e.target.files));
                    // Allow re-selecting the same file after a removal.
                    e.target.value = '';
                  }}
                  disabled={isUploadingImages || (formData.images || []).length >= MAX_PHOTOS}
                />
                <label
                  htmlFor="photo-upload"
                  className={`${css.fileInputLabel} ${
                    isUploadingImages || (formData.images || []).length >= MAX_PHOTOS
                      ? css.fileInputLabelDisabled
                      : ''
                  }`}
                >
                  <span className={css.uploadIcon}>
                    {isUploadingImages ? '⏳' : '📷'}
                  </span>
                  <span>
                    {isUploadingImages
                      ? t('photosProcessing')
                      : (formData.images || []).length >= MAX_PHOTOS
                      ? t('photosMaxReached', { max: MAX_PHOTOS })
                      : t('choosePhotos')}
                  </span>
                </label>
              </div>
              {errors.images && <div className={css.error}>{errors.images}</div>}
              {isUploadingImages && (
                <div className={css.uploadingMessage}>
                  {t('imagesProcessingWait')}
                </div>
              )}
            </div>

            {formData.images && formData.images.length > 0 && (
              <div className={css.imagePreviewGrid}>
                {formData.images.map((image, index) => {
                  // Безопасно получаем URL для изображения
                  let imageUrl = '';
                  if (image.base64) {
                    imageUrl = image.base64;
                  } else if (image instanceof File || image instanceof Blob) {
                    // Если это новый File/Blob объект
                    imageUrl = URL.createObjectURL(image);
                  }
                  
                  if (!imageUrl) return null; // Пропускаем, если нет URL
                  
                  return (
                    <div key={index} className={css.imagePreviewItem}>
                      <img 
                        src={imageUrl} 
                        alt={t('photoAlt', { index: index + 1 })}
                        className={css.previewImage}
                      />
                      <button
                        type="button"
                        className={css.removeImageButton}
                        onClick={() => handleRemoveImage(index)}
                        title={t('removePhoto')}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className={css.infoBox}>
              📷 {t('photosInfo')}
            </div>

            <div className={css.actions}>
              {!isFirstStep() && (
                <SecondaryButton onClick={handlePrevious}>
                  {t('back')}
                </SecondaryButton>
              )}
              <PrimaryButton 
                className={css.finishButton}
                onClick={handleFinish}
              >
                {isAuthenticated ? t('publish') : t('signupAndPublish')}
              </PrimaryButton>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const progressPercent = ((getCurrentStepIndex() + 1) / STEP_ORDER.length) * 100;

  return (
    <Page
      title={t('metaTitle')}
      description={t('metaDescription')}
      scrollingDisabled={false}
      noindex
    >
      <TopbarContainer />
      <LayoutSingleColumn>
        <div className={css.root}>
          {!isAuthenticated && (
            <div className={css.guestBanner}>
              <div className={css.bannerContent}>
                <div className={css.bannerTitle}>
                  <FormattedMessage id="GuestListingWizard.bannerTitle" />
                </div>
                <div className={css.bannerText}>
                  <FormattedMessage id="GuestListingWizard.bannerText" />
                </div>
              </div>
            </div>
          )}

          {/* Строка с названием задания и процентом */}
          <div className={css.completionStatus}>
            {t('completionStatus', { title: statusTitle(), percent: getCompletionPercentage() })}
          </div>

          {draftSaveError && <div className={css.draftSaveError}>{draftSaveError}</div>}

          {/* Детальный прогресс бар */}
          <div className={css.progressContainer}>
            <div className={css.stepsIndicator}>
              {STEP_ORDER.map((step, index) => {
                const isCurrent = index === getCurrentStepIndex();
                const isCompleted = index < getCurrentStepIndex();
                const stepNames = {
                  [STEPS.TITLE]: t('stepTitle'),
                  [STEPS.DETAILS]: t('stepDetails'),
                  [STEPS.LOCATION]: t('stepLocation'),
                  [STEPS.PRICING]: t('pricingStepTitle'),
                  [STEPS.PHOTOS]: t('stepPhotos'),
                };
                
                return (
                  <div 
                    key={step} 
                    className={`${css.stepIndicator} ${isCurrent ? css.current : ''} ${isCompleted ? css.completed : ''}`}
                  >
                    <div className={css.stepNumber}>
                      {isCompleted ? '✓' : index + 1}
                    </div>
                    <div className={css.stepLabel}>{stepNames[step]}</div>
                  </div>
                );
              })}
            </div>
            <div className={css.progressBar}>
              <div className={css.progressFill} style={{ width: `${progressPercent}%` }} />
            </div>
          </div>

          {/* Голос только для вошедших: у гостя не к чему привязать дневной
              лимит, а каждая сессия оплачивается. Открыт ли пилот этому
              пользователю, VoiceIntake спрашивает у сервера сам. Стоит вне
              шагов: смена шага не должна обрывать разговор. */}
          {isAuthenticated ? (
            <VoiceIntake
              onFields={applyVoiceFields}
              screen={voiceScreenFor(currentStep, formData)}
              currentFields={voiceCurrentFields}
              hasPhotos={(formData.images || []).length > 0}
            />
          ) : null}

          {/* Пока категория не выбрана, показываем число специалистов площадки */}
          <CategorySpecialistsCard
            categoryId={formData.category}
            categoryName={categories.find(cat => cat.id === formData.category)?.name}
            location={formData.location}
          />

          {/* Содержимое шага */}
          {renderStepContent()}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default GuestListingWizard;

