import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import VerificationPage from './VerificationPage';

const { screen } = testingLibrary;

describe('VerificationPage', () => {
  it('explains the benefits and steps and asks unverified specialists to write by email', () => {
    render(<VerificationPage />, {
      initialState: { user: { currentUser: createCurrentUser('specialist') } },
    });

    expect(screen.getByText('VerificationPage.benefitChatgptTitle')).toBeInTheDocument();
    expect(screen.getByText('VerificationPage.benefitTopOfListTitle')).toBeInTheDocument();
    expect(screen.getByText('VerificationPage.stepWriteTitle')).toBeInTheDocument();
    expect(screen.getByText('VerificationPage.stepBadgeTitle')).toBeInTheDocument();

    const contact = screen.getByText('VerificationPage.contactButton').closest('a');
    expect(contact.getAttribute('href')).toMatch(/^mailto:verification@youdu\.ae\?subject=/);
  });
});
