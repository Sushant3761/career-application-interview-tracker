import { Database } from '../../database/db';
import { AuditService } from '../../services/audit.service';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';

export interface UpdateProfileInput {
  fullName?: string;
  educationDegree?: string;
  educationBranch?: string;
  graduationYear?: number;
  cgpa?: number;
  skillsList?: string[];
  resumeUrl?: string;
  portfolioUrl?: string;
}

export class UserService {
  public static async getProfile(userId: string) {
    const user = await Database.queryOne(
      `SELECT id, email, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list, resume_url, portfolio_url, created_at, updated_at
       FROM users WHERE id = ?`,
      [userId]
    );

    if (!user) {
      const error: any = new Error('User profile not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      educationDegree: user.education_degree || 'NOT PROVIDED',
      educationBranch: user.education_branch || 'NOT PROVIDED',
      graduationYear: user.graduation_year ?? 'NOT PROVIDED',
      cgpa: user.cgpa ?? 'NOT PROVIDED',
      skillsList: JSON.parse(user.skills_list || '[]'),
      resumeUrl: user.resume_url || 'NOT PROVIDED',
      portfolioUrl: user.portfolio_url || 'NOT PROVIDED',
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };
  }

  public static async updateProfile(userId: string, input: UpdateProfileInput) {
    const existingProfile = await this.getProfile(userId);

    const updatedFullName = input.fullName ?? existingProfile.fullName;
    const updatedDegree = input.educationDegree ?? (existingProfile.educationDegree === 'NOT PROVIDED' ? null : existingProfile.educationDegree);
    const updatedBranch = input.educationBranch ?? (existingProfile.educationBranch === 'NOT PROVIDED' ? null : existingProfile.educationBranch);
    const updatedGradYear = input.graduationYear ?? (existingProfile.graduationYear === 'NOT PROVIDED' ? null : existingProfile.graduationYear);
    const updatedCgpa = input.cgpa ?? (existingProfile.cgpa === 'NOT PROVIDED' ? null : existingProfile.cgpa);
    const updatedSkillsJson = input.skillsList ? JSON.stringify(input.skillsList) : JSON.stringify(existingProfile.skillsList);
    const updatedResumeUrl = input.resumeUrl ?? (existingProfile.resumeUrl === 'NOT PROVIDED' ? null : existingProfile.resumeUrl);
    const updatedPortfolioUrl = input.portfolioUrl ?? (existingProfile.portfolioUrl === 'NOT PROVIDED' ? null : existingProfile.portfolioUrl);

    await Database.runTransaction(async () => {
      await Database.execute(
        `UPDATE users
         SET full_name = ?, education_degree = ?, education_branch = ?, graduation_year = ?, cgpa = ?, skills_list = ?, resume_url = ?, portfolio_url = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          updatedFullName,
          updatedDegree,
          updatedBranch,
          updatedGradYear,
          updatedCgpa,
          updatedSkillsJson,
          updatedResumeUrl,
          updatedPortfolioUrl,
          userId,
        ]
      );

      await AuditService.log({
        userId,
        entityName: 'UserProfile',
        entityId: userId,
        action: 'UPDATE',
        oldValue: existingProfile,
        newValue: {
          fullName: updatedFullName,
          educationDegree: updatedDegree,
          educationBranch: updatedBranch,
          graduationYear: updatedGradYear,
          cgpa: updatedCgpa,
          skillsList: input.skillsList ?? existingProfile.skillsList,
          resumeUrl: updatedResumeUrl,
          portfolioUrl: updatedPortfolioUrl,
        },
        sourceType: 'USER_PROVIDED',
      });
    });

    return this.getProfile(userId);
  }
}
