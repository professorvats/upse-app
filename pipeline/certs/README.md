// "ISRG Root YE", cross-signed by "ISRG Root X2".
//
// Why this file exists: ncert.nic.in serves a certificate issued by Let's Encrypt's "YE1"
// intermediate, which chains to the new root "ISRG Root YE". Node's bundled trust store does not
// contain that root yet, so Node refuses the connection (UNABLE_TO_GET_ISSUER_CERT_LOCALLY) while
// browsers and curl connect. Adding this certificate lets Node build the chain through
// "ISRG Root X2", which it already trusts. Verification stays fully enabled.
//
//   leaf: CN=ncert.nic.in  <-  Let's Encrypt YE1  <-  ISRG Root YE (this file)  <-  ISRG Root X2 (trusted)
//
// Source: the CA Issuers URL (http://ye.i.lencr.org/) named in the YE1 certificate itself.
// Subject:  C=US, O=ISRG, CN=Root YE
// Issuer:   C=US, O=Internet Security Research Group, CN=ISRG Root X2
// Validity: May 13 2026 – Sep 2 2032
// SHA-256 fingerprint of the DER form:
//   0F:C0:90:1C:CA:2B:AE:9E:9F:DB:B0:2D:50:D0:2F:10:94:F7:B3:66:72:08:69:91:B9:E8:97:62:6D:C4:85:F0
//
// To re-check it:  openssl x509 -in this-file -noout -subject -issuer -fingerprint -sha256
// Remove this file once Node's bundled store includes ISRG Root YE.
