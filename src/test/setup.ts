/* Shared test setup: lazy screens load via dynamic import, which is slow on busy CI machines. */
import { configure } from '@testing-library/react';

configure({ asyncUtilTimeout: 5000 });
