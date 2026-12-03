import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type {
  Courier,
  CourierStatus,
  CourierVehicle,
} from '../../../database/entities/courier.entity';

export class CourierDto {
  id!: string;
  companyId!: string;
  name!: string;
  phone!: string;
  vehicle!: CourierVehicle;
  status!: CourierStatus;
  locationConsent!: boolean;
}

export function toCourierDto(c: Courier): CourierDto {
  return {
    id: c.id,
    companyId: c.companyId,
    name: c.name,
    phone: c.phone,
    vehicle: c.vehicle,
    status: c.status,
    locationConsent: c.locationConsent,
  };
}

export class CreateCourierDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(20)
  phone!: string;

  @IsIn(['motorcycle', 'bicycle', 'car'])
  @IsOptional()
  vehicle?: CourierVehicle;
}

export class ConsentDto {
  /** true registers consent with timestamp; false revokes */
  @IsIn([true, false])
  consent!: boolean;
}

export class UpdateCourierStatusDto {
  @IsIn(['offline', 'available', 'on_route'])
  status!: CourierStatus;
}

export class OptionalIdDto {
  @IsUUID()
  @IsOptional()
  id?: string;
}
