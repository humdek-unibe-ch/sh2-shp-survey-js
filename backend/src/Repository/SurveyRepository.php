<?php
/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/

declare(strict_types=1);

namespace Humdek\SurveyJsBundle\Repository;

use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Humdek\SurveyJsBundle\Entity\Survey;

/**
 * @extends ServiceEntityRepository<Survey>
 */
class SurveyRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Survey::class);
    }

    /** A survey that is not deleted. */
    public function findLive(int $id): ?Survey
    {
        return $this->findOneBy(['id' => $id, 'deletedAt' => null]);
    }

    /** A survey that is not deleted, by its public key. */
    public function findOneBySurveyId(string $surveyId): ?Survey
    {
        return $this->findOneBy(['surveyId' => $surveyId, 'deletedAt' => null]);
    }

    /**
     * Every survey that is not deleted (or only the deleted ones), archived ones included (the admin list filters them by
     * state; the section picker hides them), last changed first.
     *
     * @return Survey[]
     */
    public function findAllNewestFirst(bool $deleted = false): array
    {
        return $this->createQueryBuilder('s')
            ->where($deleted ? 's.deletedAt IS NOT NULL' : 's.deletedAt IS NULL')
            ->orderBy('s.updatedAt', 'DESC')
            ->getQuery()
            ->getResult();
    }
}
