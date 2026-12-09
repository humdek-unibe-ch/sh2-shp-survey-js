<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Service;

use JsonSchema\Constraints\Constraint;
use JsonSchema\Validator;

/**
 * Request-body checks of the plugin's API against the JSON Schemas shipped
 * under `Resources/schemas/requests/`. Controllers build the HTTP reply through
 * the host's {@see \App\Service\Core\ApiResponseFormatter} (rule 1.4 / 7.22);
 * this service never touches the request or builds a response.
 */
class SurveyJsApi
{
    private const SCHEMA_DIR = __DIR__ . '/../Resources/schemas/';

    /**
     * Validation error messages for a request body that breaks its schema, or
     * null when it holds. The raw JSON is checked (decoded as objects, so `{}`
     * stays an object); an empty body counts as `{}`. `$schema` is a path under
     * `Resources/schemas/` without `.json`.
     *
     * A non-JSON body returns a single message so the controller can answer 400
     * the same way as before.
     *
     * @return list<string>|null
     */
    public function validationErrors(string $content, string $schema): ?array
    {
        $file = self::SCHEMA_DIR . $schema . '.json';
        $definition = json_decode((string) file_get_contents($file));
        if (!is_object($definition)) {
            throw new \LogicException(sprintf('Request schema "%s" is missing or not JSON.', $schema));
        }
        $trimmed = trim($content);
        if ($trimmed === '') {
            $data = new \stdClass();
        } else {
            $data = json_decode($trimmed);
            if (json_last_error() !== JSON_ERROR_NONE) {
                return ['The request body is not JSON.'];
            }
        }
        $validator = new Validator();
        $validator->validate($data, $definition, Constraint::CHECK_MODE_NORMAL);
        if ($validator->isValid()) {
            return null;
        }
        $errors = [];
        foreach ($validator->getErrors() as $error) {
            $property = is_array($error) && is_string($error['property'] ?? null) && $error['property'] !== '' ? $error['property'] : 'request';
            $message = is_array($error) && is_string($error['message'] ?? null) ? $error['message'] : 'is not valid';
            $errors[] = sprintf("Field '%s': %s", $property, $message);
        }

        return $errors;
    }
}
