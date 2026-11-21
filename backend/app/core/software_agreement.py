"""Versioned legal draft and tamper-evident receipts. Counsel review before release."""
import hashlib
import hmac
import json
from datetime import timezone
from uuid import UUID
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import text
from app.config import settings

AGREEMENT_VERSION = '2026.1'
COMPANY = 'Dynasoft Applied Systems Pvt. Ltd.'
COPYRIGHT = '\u00a9 2026 Dynasoft Applied Systems Pvt. Ltd. All Rights Reserved.'
# A dedicated mounted secret lets session keys rotate independently. Load once.
_receipt_key = (Path(settings.SOFTWARE_AGREEMENT_RECEIPT_KEY_FILE).read_text(encoding='utf-8').strip()
                if settings.SOFTWARE_AGREEMENT_RECEIPT_KEY_FILE else settings.SECRET_KEY)
if settings.SOFTWARE_AGREEMENT_RECEIPT_KEY_FILE and len(_receipt_key) < 32:
    raise ValueError('Software agreement receipt key must contain at least 32 characters')
SECTIONS = [
    ('1. Parties, ownership and copyright',
     'This Software License Agreement and Terms & Conditions govern use of the application identified above (the Software), supplied by Dynasoft Applied Systems Pvt. Ltd. (Dynasoft). The Software is licensed, not sold. Dynasoft and its licensors retain ownership, copyright, trade secrets and other intellectual property rights in the Software, documentation and updates. You retain rights in your own data. Third-party and open-source components remain subject to their applicable notices and licenses; these terms do not restrict rights granted by those licenses.'),
    ('2. License grant and authorized use',
     'Subject to a valid license and compliance with this agreement, Dynasoft grants the licensed customer a limited, non-exclusive right to use the Software for its authorized internal purposes, within the users, assets, features, installation and duration specified in its order or license. Authorized personnel may use it on the customer\'s behalf. No sublicensing, resale, rental, service-bureau use or transfer is permitted without written authorization or a right required by applicable law. A separately signed agreement prevails over conflicting provisions here.'),
    ('3. Copying and distribution',
     'Do not copy or distribute the Software or documentation except for authorized installation, reasonable backup and recovery, or acts permitted by applicable law. Preserve copyright and proprietary notices on permitted copies. Do not share license files, activation credentials or access accounts with unauthorized persons or use them to exceed agreed entitlements.'),
    ('4. Source code and intellectual property',
     'No source-code rights are granted unless expressly provided in a separate written agreement or applicable third-party license. Do not disclose proprietary source code, trade secrets, license-signing material or confidential technical documentation without authorization. Do not remove attribution or represent Dynasoft\'s work as your own. Nothing transfers ownership of customer data to Dynasoft.'),
    ('5. Modification and reverse engineering',
     'Except with written permission or as permitted by applicable law, do not modify, translate, decompile, disassemble, reverse engineer or create derivative works of the Software, or circumvent license or security controls. These restrictions do not exclude mandatory legal exceptions, including applicable rights of a lawful possessor relating to use, backup, study, testing or interoperability under Indian copyright law.'),
    ('6. Activation, validity and operational responsibility',
     'Use may require activation against the licensed installation and is limited by the signed license\'s validity and entitlements. Acceptance of these terms does not activate a license or expand its scope. Trial use, if expressly granted, is limited to the stated evaluation period and purposes. Expiry, revocation or unauthorized transfer may restrict access. Plan renewals, independent data backups and continuity arrangements. You are responsible for lawful deployment, authorized monitoring, competent supervision and verification of outputs before operational decisions.'),
    ('7. Updates, maintenance and support',
     'Updates, maintenance, service levels and support are provided only as specified in the applicable order or support agreement. Updates may change functionality and system requirements. Dynasoft will communicate material agreement changes through a new version requiring acceptance before continued access. Changes do not retrospectively alter accrued rights or override a separately signed agreement. Review updates, compatibility and backup requirements before deployment.'),
    ('8. Confidentiality and data protection',
     'Each party must protect the other\'s confidential information with reasonable care and use it only for authorized purposes. This excludes information lawfully public, independently developed, or lawfully obtained without confidentiality restrictions. Disclosures required by law are permitted, with notice where lawful. The customer must have authority and a lawful basis for data entered or processed, manage access and retention, and comply with applicable privacy and security law. Processing roles, security duties, incident handling, transfers and deletion must be addressed in the applicable privacy notice and data-processing agreement. Acceptance here is not consent to unrelated personal-data processing. C2 stores your account identifier, agreement version and text digest, and server-recorded acceptance time to evidence acceptance; access and retention must follow the applicable privacy notice and legal obligations.'),
    ('9. Warranty disclaimer',
     'Except for express commitments in a signed agreement and warranties or rights that cannot lawfully be excluded, the Software is provided as available without implied warranties of merchantability, fitness for a particular purpose or uninterrupted or error-free operation. Dynasoft does not warrant that every threat, event or operational condition will be detected. This clause does not exclude mandatory statutory remedies or replace expressly agreed service obligations.'),
    ('10. Limitation of liability',
     'To the extent permitted by law and except as provided in a separately signed agreement, neither party is liable for indirect or consequential loss or loss of anticipated profit arising from this agreement. Dynasoft\'s aggregate liability arising from the Software is limited to the fees paid or payable for the affected Software in the twelve months preceding the event giving rise to the claim. These exclusions and limits do not apply to fraud, wilful misconduct, or liability that cannot lawfully be excluded or limited. Any mandatory consumer or other statutory rights remain unaffected.'),
    ('11. Termination and consequences',
     'This license ends on expiry of its agreed term or as permitted by the applicable signed agreement. Dynasoft may terminate for a material breach that remains unremedied thirty days after written notice, or sooner where required by law or necessary to address unlawful use or a serious security threat. After termination, stop unauthorized use and remove copies except records required by law and backups retained under agreed retention controls. Data export, transition assistance and deletion are governed by the applicable order and data-processing arrangements. Ownership, confidentiality, accrued obligations and provisions intended to survive remain effective.'),
    ('12. Governing law and jurisdiction',
     'This agreement is governed by the laws of India. Disputes are subject to courts in India having competent territorial and subject-matter jurisdiction, unless a valid separately signed dispute-resolution agreement applies. Nothing here removes a mandatory statutory forum or remedy. No particular city or exclusive venue is designated by these standard terms.'),
    ('13. Acceptance and authority',
     'Select the acknowledgment and I Agree only after reviewing these terms. Your authenticated acceptance is recorded for the displayed agreement version and document. You confirm that you are authorized to use the Software and, if accepting on behalf of an organization, have authority to do so. If you do not agree or lack that authority, select Decline and do not proceed. You can review these terms later through Help > About > View License Agreement. A new agreement version requires a new acceptance; prior records are retained subject to the applicable retention policy.'),
]


def document():
    return {'version': AGREEMENT_VERSION, 'company': COMPANY, 'application_name': settings.APP_NAME,
            'copyright': COPYRIGHT, 'title': 'Software License Agreement and Terms & Conditions',
            'sections': [{'heading': heading, 'body': body} for heading, body in SECTIONS]}


def document_text():
    return json.dumps(document(), ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def document_hash():
    return hashlib.sha256(document_text().encode()).hexdigest()


def receipt_signature(user_id, version, digest, accepted_at):
    key = hmac.new(_receipt_key.encode(), b'c2-software-agreement-v1', hashlib.sha256).digest()
    message = json.dumps([str(UUID(str(user_id))), version, digest, accepted_at.astimezone(timezone.utc).isoformat()], separators=(',', ':'))
    return hmac.new(key, message.encode(), hashlib.sha256).hexdigest()


async def acceptance(db, user_id):
    row = (await db.execute(text('''SELECT accepted_at, receipt_hmac FROM software_agreement_acceptance
        WHERE user_id=:user_id AND agreement_version=:version AND content_sha256=:digest'''),
        {'user_id': UUID(str(user_id)), 'version': AGREEMENT_VERSION, 'digest': document_hash()})).mappings().first()
    if row and hmac.compare_digest(row['receipt_hmac'], receipt_signature(user_id, AGREEMENT_VERSION, document_hash(), row['accepted_at'])):
        return row['accepted_at']
    return None


async def require_acceptance(user_id):
    from app.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        if not await acceptance(db, user_id):
            raise HTTPException(403, {'code': 'AGREEMENT_REQUIRED', 'message': 'Accept the current software agreement to continue.'})


async def accept(db, user_id, version, digest):
    if version != AGREEMENT_VERSION or digest != document_hash():
        raise HTTPException(409, 'The agreement has changed. Reload and review the current version.')
    existing = await acceptance(db, user_id)
    if existing:
        return existing  # A valid receipt already exists; keep it unchanged.
    stamp = (await db.execute(text('SELECT clock_timestamp()'))).scalar_one().astimezone(timezone.utc)
    # A row may already exist whose receipt no longer verifies (for example it was signed with a
    # different key). The user has just re-accepted, so replace it with a freshly signed receipt
    # instead of leaving them blocked on it.
    await db.execute(text('''INSERT INTO software_agreement_acceptance
        (user_id, agreement_version, content_sha256, accepted_at, receipt_hmac, agreement_document)
        VALUES (:user_id, :version, :digest, :stamp, :signature, :document)
        ON CONFLICT (user_id, agreement_version, content_sha256) DO UPDATE SET
            accepted_at = EXCLUDED.accepted_at,
            receipt_hmac = EXCLUDED.receipt_hmac,
            agreement_document = EXCLUDED.agreement_document'''),
        {'user_id': UUID(str(user_id)), 'version': version, 'digest': digest, 'stamp': stamp,
         'signature': receipt_signature(user_id, version, digest, stamp), 'document': document_text()})
    await db.commit()
    recorded = await acceptance(db, user_id)
    if not recorded:
        raise HTTPException(409, 'The existing acceptance receipt could not be verified. Contact your administrator.')
    return recorded
