import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Button } from './ui';
import { shareSummaryPdf } from '../utils/moneyPdf';

// "Summary PDF" for a money section. build() returns the document (may be async).
export default function PdfButton({ build, preparedBy, title = 'Summary PDF', style }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      small
      variant="light"
      icon="document-text-outline"
      title={title}
      loading={busy}
      style={[{ alignSelf: 'flex-start', marginBottom: 12 }, style]}
      onPress={async () => {
        setBusy(true);
        try {
          await shareSummaryPdf(await build(), { preparedBy });
        } catch (e) {
          Alert.alert('Could not create the PDF', e.message);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
