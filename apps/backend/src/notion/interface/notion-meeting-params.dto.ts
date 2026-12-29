import {
  type BugReportRequest,
  FEEDBACK_LIMITS,
  FEEDBACK_LOCATIONS,
  type FeedbackLocation,
  type ImprovementReportRequest,
} from '@convene/shared-interfaces';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/** 즉시 경로의 파라미터(GET 확인 페이지 query · POST 생성 body 공용). */
export class NotionMeetingParamsDto {
  @IsString()
  @IsNotEmpty()
  issueId!: string;

  @IsString()
  @IsNotEmpty()
  sig!: string;
}

const NOT_BLANK = /\S/;

/** 버그 제보·개선 의견이 같이 받는 칸. 빈 선택 값은 노션 본문에서 처리한다. */
class FeedbackDto {
  @IsString()
  @Matches(NOT_BLANK)
  @MaxLength(FEEDBACK_LIMITS.summaryMax)
  summary!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FEEDBACK_LOCATIONS.length)
  @IsIn(FEEDBACK_LOCATIONS, { each: true })
  locations!: FeedbackLocation[];

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  otherLocation?: string;

  @IsArray()
  @ArrayMaxSize(FEEDBACK_LIMITS.imagesMax)
  @IsUUID('all', { each: true })
  imageUploadIds!: string[];
}

/** 사용 환경(meetingCode~language)은 사용자가 아니라 브라우저가 채운다. */
export class BugReportDto extends FeedbackDto implements BugReportRequest {
  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.textMax)
  reproduce?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  meetingCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  device?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  browser?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  network?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  viewport?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.shortTextMax)
  language?: string;
}

export class ImprovementReportDto extends FeedbackDto implements ImprovementReportRequest {
  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_LIMITS.textMax)
  reason?: string;
}
