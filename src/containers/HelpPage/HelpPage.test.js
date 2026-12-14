import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import HelpPage from './HelpPage';

const { screen, userEvent } = testingLibrary;

describe('HelpPage', () => {
  it('shows the app and ChatGPT questions under their own category', async () => {
    render(<HelpPage />);

    await userEvent.click(screen.getByText('HelpPage.faqCategoryApps'));

    expect(screen.getByText('HelpPage.faqCustomerAppQuestion')).toBeInTheDocument();
    expect(screen.getByText('HelpPage.faqSpecialistAppQuestion')).toBeInTheDocument();
    expect(screen.getByText('HelpPage.faqChatgptConnectQuestion')).toBeInTheDocument();

    await userEvent.click(screen.getByText('HelpPage.faqChatgptConnectQuestion'));

    expect(screen.getByText('HelpPage.faqChatgptConnectAnswer')).toBeInTheDocument();
  });

  it('asks specialists to collect reviews', async () => {
    render(<HelpPage />);

    await userEvent.click(screen.getByText('HelpPage.faqCategorySpecialists'));

    expect(screen.getByText('HelpPage.faqAskForReviewsQuestion')).toBeInTheDocument();
  });
});
