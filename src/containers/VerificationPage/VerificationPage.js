import React, { useState, useEffect } from 'react';
import { bool, func } from 'prop-types';
import { compose } from 'redux';
import { connect } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { propTypes } from '../../util/types';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import {
  LayoutSideNavigation,
  NamedLink,
  Page,
  PrimaryButton,
  SecondaryButton,
  IconCheckmark,
  IconSpinner,
  VerificationBadge,
} from '../../components';

import TopbarContainer from '../TopbarContainer/TopbarContainer';
import FooterContainer from '../FooterContainer/FooterContainer';

import { uploadVerificationDocuments, clearVerificationState } from './VerificationPage.duck';

import css from './VerificationPage.module.css';

const VERIFICATION_EMAIL = 'verification@youdu.ae';
const BENEFITS = ['chatgpt', 'topOfList', 'badge', 'catalog', 'trust'];
const STEPS = ['write', 'documents', 'review', 'badge'];

const capitalize = str => str.charAt(0).toUpperCase() + str.slice(1);

const VerificationPageComponent = props => {
  const {
    scrollingDisabled,
    currentUser,
    uploadInProgress,
    uploadSuccess,
    uploadError,
    onUploadDocuments,
    onClearState,
  } = props;

  const intl = useIntl();
  const [showUploadForm, setShowUploadForm] = useState(false); // ✅ Показать форму вместо pending

  // ✅ Обрабатываем два формата isVerified: boolean или объект {isVerified: true}
  const publicData = currentUser?.attributes?.profile?.publicData;
  const isVerifiedValue = publicData?.isVerified;
  const isVerified = 
    isVerifiedValue === true || 
    (typeof isVerifiedValue === 'object' && isVerifiedValue?.isVerified === true);
  
  const verificationStatus =
    currentUser?.attributes?.profile?.protectedData?.verificationDocuments?.[0]?.status || null;

  useEffect(() => {
    return () => {
      onClearState();
    };
  }, []);


  const title = intl.formatMessage({ id: 'VerificationPage.title' });
  const schemaTitle = intl.formatMessage({ id: 'VerificationPage.schemaTitle' });

  // If already verified
  if (isVerified) {
    return (
      <Page title={title} scrollingDisabled={scrollingDisabled} schema={{ '@type': 'WebPage' }}>
        <LayoutSideNavigation
          topbar={<TopbarContainer />}
          footer={<FooterContainer />}
          useAccountSettingsNav
          accountSettingsNavProps={{ currentPage: 'VerificationPage' }}
        >
          <div className={css.content}>
            <h1 className={css.title}>
              <FormattedMessage id="VerificationPage.title" />
            </h1>
            <div className={css.verifiedContent}>
              <IconCheckmark className={css.successIcon} />
              <h2 className={css.successTitle}>
                <FormattedMessage id="VerificationPage.alreadyVerified" />
              </h2>
              <p className={css.successText}>
                <FormattedMessage id="VerificationPage.alreadyVerifiedDescription" />
              </p>
            </div>
          </div>
        </LayoutSideNavigation>
      </Page>
    );
  }

  // If documents are pending review (and user hasn't clicked "Upload different documents")
  if (verificationStatus === 'pending' && !uploadSuccess && !showUploadForm) {
    return (
      <Page title={title} scrollingDisabled={scrollingDisabled} schema={{ '@type': 'WebPage' }}>
        <LayoutSideNavigation
          topbar={<TopbarContainer />}
          footer={<FooterContainer />}
          useAccountSettingsNav
          accountSettingsNavProps={{ currentPage: 'VerificationPage' }}
        >
          <div className={css.content}>
            <h1 className={css.title}>
              <FormattedMessage id="VerificationPage.title" />
            </h1>
            <div className={css.pendingContent}>
              <IconSpinner className={css.pendingIcon} />
              <h2 className={css.pendingTitle}>
                <FormattedMessage id="VerificationPage.pendingReview" />
              </h2>
              <p className={css.pendingText}>
                <FormattedMessage id="VerificationPage.pendingReviewDescription" />
              </p>
              <SecondaryButton
                onClick={() => {
                  console.log('🔵 Reupload button clicked, showing upload form');
                  setShowUploadForm(true);
                  onClearState();
                }}
                className={css.reuploadButton}
              >
                <FormattedMessage id="VerificationPage.reuploadButton" />
              </SecondaryButton>
            </div>
          </div>
        </LayoutSideNavigation>
      </Page>
    );
  }

  // Upload form
  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} schema={{ '@type': 'WebPage' }}>
      <LayoutSideNavigation
        topbar={<TopbarContainer />}
        footer={<FooterContainer />}
        useAccountSettingsNav
        accountSettingsNavProps={{ currentPage: 'VerificationPage' }}
      >
        <div className={css.content}>
          <h1 className={css.title}>
            <FormattedMessage id="VerificationPage.title" />
          </h1>
          <h2 className={css.lead}>
            <FormattedMessage id="VerificationPage.leadTitle" />
          </h2>
          <p className={css.description}>
            <FormattedMessage id="VerificationPage.description" />
          </p>

          <div className={css.badgeExample}>
            <span className={css.badgeExampleLabel}>
              <FormattedMessage id="VerificationPage.badgeExample" />
            </span>
            <VerificationBadge isVerified={true} />
          </div>

          <section className={css.section}>
            <h3 className={css.sectionTitle}>
              <FormattedMessage id="VerificationPage.benefitsTitle" />
            </h3>
            <ul className={css.benefits}>
              {BENEFITS.map(benefit => (
                <li key={benefit} className={benefit === 'chatgpt' ? css.benefitMain : css.benefit}>
                  <h4 className={css.benefitTitle}>
                    <FormattedMessage id={`VerificationPage.benefit${capitalize(benefit)}Title`} />
                  </h4>
                  <p className={css.benefitText}>
                    <FormattedMessage id={`VerificationPage.benefit${capitalize(benefit)}Text`} />
                  </p>
                  {benefit === 'chatgpt' ? (
                    <p className={css.benefitNote}>
                      <FormattedMessage
                        id="VerificationPage.benefitChatgptNote"
                        values={{
                          settingsLink: (
                            <NamedLink name="ProfileSettingsPage">
                              <FormattedMessage id="VerificationPage.benefitChatgptNoteLink" />
                            </NamedLink>
                          ),
                        }}
                      />
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section className={css.section}>
            <h3 className={css.sectionTitle}>
              <FormattedMessage id="VerificationPage.stepsTitle" />
            </h3>
            <ol className={css.steps}>
              {STEPS.map((step, index) => (
                <li key={step} className={css.step}>
                  <span className={css.stepNumber}>{index + 1}</span>
                  <div>
                    <h4 className={css.stepTitle}>
                      <FormattedMessage id={`VerificationPage.step${capitalize(step)}Title`} />
                    </h4>
                    <p className={css.stepText}>
                      <FormattedMessage id={`VerificationPage.step${capitalize(step)}Text`} />
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <div className={css.contactBox}>
            <p className={css.contactText}>
              <FormattedMessage
                id="VerificationPage.howToVerify"
                values={{ email: VERIFICATION_EMAIL }}
              />
            </p>
            <a
              className={css.contactButton}
              href={`mailto:${VERIFICATION_EMAIL}?subject=${encodeURIComponent(
                intl.formatMessage({ id: 'VerificationPage.mailSubject' })
              )}`}
            >
              <FormattedMessage
                id="VerificationPage.contactButton"
                values={{ email: VERIFICATION_EMAIL }}
              />
            </a>
            <p className={css.contactHint}>
              <FormattedMessage id="VerificationPage.contactHint" />
            </p>
          </div>

          <p className={css.infoText}>
            <FormattedMessage id="VerificationPage.contactSupport" />
          </p>
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

VerificationPageComponent.defaultProps = {
  currentUser: null,
  uploadError: null,
};

VerificationPageComponent.propTypes = {
  scrollingDisabled: bool.isRequired,
  currentUser: propTypes.currentUser,
  uploadInProgress: bool.isRequired,
  uploadSuccess: bool.isRequired,
  uploadError: propTypes.error,
  onUploadDocuments: func.isRequired,
  onClearState: func.isRequired,
};

const mapStateToProps = state => {
  const { currentUser } = state.user;
  const { uploadInProgress, uploadSuccess, uploadError } = state.VerificationPage;

  return {
    scrollingDisabled: isScrollingDisabled(state),
    currentUser,
    uploadInProgress,
    uploadSuccess,
    uploadError,
  };
};

const mapDispatchToProps = dispatch => ({
  onUploadDocuments: (files, documentType) =>
    dispatch(uploadVerificationDocuments(files, documentType)),
  onClearState: () => dispatch(clearVerificationState()),
});

const VerificationPage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(VerificationPageComponent);

export default VerificationPage;
