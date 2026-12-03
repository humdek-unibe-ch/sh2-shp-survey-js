<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use Symfony\Component\HttpFoundation\Request;

/**
 * The secret that makes a guest the owner of a response opened by a link code
 * (`auto_session_key`, `update_based_on`). The code names the row and travels
 * in the link; the claim token stays in the browser or the app. The server
 * makes it on the first save and keeps only its hash.
 *
 * A new token is stored as `new:<hash>` until a save has used it. While it is
 * unused, the same browser (its guest key) may save again without it and gets
 * another one, so a lost reply to the first save locks nobody out.
 *
 * One object per request: it holds the token the caller sent and, after the
 * save, the one to hand back ({@see issued()}).
 */
final class SurveyClaim
{
    public const HEADER_NAME = 'X-SurveyJs-Claim-Token';
    public const QUERY_NAME = 'claim_token';
    private const UNUSED = 'new:';

    private ?string $issued = null;

    public function __construct(private readonly ?string $token = null)
    {
    }

    public static function fromRequest(Request $request): self
    {
        foreach ([$request->headers->get(self::HEADER_NAME), $request->query->get(self::QUERY_NAME)] as $token) {
            if (is_string($token) && preg_match('/^[a-f0-9]{64}$/', $token) === 1) {
                return new self($token);
            }
        }

        return new self();
    }

    /**
     * The name under which the client keeps the token of this survey's link
     * code; it does not show the code.
     *
     * @param array{0: string, 1: string} $rowKey
     */
    public static function storageKey(string $surveyId, array $rowKey): string
    {
        return substr(hash('sha256', $surveyId . ':' . $rowKey[0] . '=' . $rowKey[1]), 0, 32);
    }

    public static function isUnused(string $stored): bool
    {
        return str_starts_with($stored, self::UNUSED);
    }

    /** Whether the caller sent the token of the row. */
    public function matches(string $stored): bool
    {
        $hash = self::isUnused($stored) ? substr($stored, strlen(self::UNUSED)) : $stored;

        return $this->token !== null && hash_equals($hash, hash('sha256', $this->token));
    }

    /** The cell a guest's save writes: the hash of the token they used, else of a new one. */
    public function cellFor(?string $stored): string
    {
        if ($this->token !== null && $stored !== null && $this->matches($stored)) {
            return hash('sha256', $this->token);
        }
        $this->issued = bin2hex(random_bytes(32));

        return self::UNUSED . hash('sha256', $this->issued);
    }

    /** The token this request made, to be sent back once; null when the caller's own stays valid. */
    public function issued(): ?string
    {
        return $this->issued;
    }
}
