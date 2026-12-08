import { NextResponse } from 'next/server';

// Digital Asset Links for the Trusted Web Activity.
// The upload-key fingerprint is used for local/sideloaded builds. After the
// first Play Console upload, add the Play App Signing SHA-256 fingerprint
// (Play Console -> App integrity -> App signing key certificate) here too,
// otherwise Android shows the browser URL bar.
const FINGERPRINTS = [
  '9E:FB:79:E1:A7:83:5C:91:6D:23:B9:A0:4F:B9:59:57:0D:31:D2:CB:47:86:16:D5:0B:C7:EC:60:F0:A4:6E:A2',
];

export function GET() {
  return NextResponse.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'tech.arkasodhara.tracker',
        sha256_cert_fingerprints: FINGERPRINTS,
      },
    },
  ]);
}
